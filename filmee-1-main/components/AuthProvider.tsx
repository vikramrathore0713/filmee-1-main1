import React, { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { User } from '../types';
import { authSessionService } from '../services/authSessionService';
import { recordAuthDiagnostic } from '../utils/authDiagnostics';
import { Loader2 } from 'lucide-react';
import { Logo } from './Logo';
import { useScrollDiagnosticState } from './ScrollDiagnostics';
import { needsAccountAction } from '../utils/emailVerification';
import { scrollDiagnosticIdentity } from '../utils/scrollDiagnostics';
import { needsProfileSetup, PROFILE_SETUP_ROUTE } from '../utils/profileSetup';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  error?: string | null;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
});

export const useAuth = () => useContext(AuthContext);

export function AuthLoadingScreen() {
  return (
    <div
      className="grid min-h-dvh place-items-center bg-background px-6 text-foreground"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-5">
        <Logo size="h-11" showTagline className="text-base text-foreground" />
        <div className="flex items-center gap-3 text-sm font-semibold text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
          Checking your session
        </div>
      </div>
    </div>
  );
}

function AuthRecoveryScreen() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-foreground" role="alert">
      <div className="max-w-sm text-center">
        <Logo size="h-11" className="mx-auto text-base" />
        <h1 className="mt-6 text-xl font-semibold">We couldn’t check your session.</h1>
        <p className="mt-3 text-sm text-muted-foreground">Check your connection, then try again.</p>
        <button
          className="mt-5 min-h-11 rounded-xl bg-primary px-6 text-primary-foreground"
          onClick={() => void authSessionService.retrySession()}
        >
          Try again
        </button>
      </div>
    </div>
  );
}

function AuthRedirect({ to, reason, state }: { to: string; reason: string; state?: { from: string } }) {
  useEffect(() => {
    recordAuthDiagnostic('route_redirect', { destination: to, reason });
  }, [to, reason]);
  return <Navigate to={to} replace state={state} />;
}

/** Central guard for every signed-in route. */
export function AuthenticatedRoute() {
  const { user, loading, error } = useAuth();
  const location = useLocation();

  if (loading) return <AuthLoadingScreen />;
  if (error) return <AuthRecoveryScreen />;

  if (!user) {
    // Older Home Screen installations may retain `/home` as their captured
    // launch URL even after the web manifest moves to `/`. Treat that one
    // protected entry point as a public-app launch so signed-out members see
    // Filmee's landing experience instead of being stranded on Sign in.
    if (location.pathname === '/home') {
      return <AuthRedirect to="/" reason="signed-out-home" />;
    }

    return (
      <AuthRedirect
        to="/login"
        reason="signed-out-protected"
        state={{
          from: `${location.pathname}${location.search}${location.hash}`,
        }}
      />
    );
  }

  if (needsAccountAction(user))
    return (
      <AuthRedirect
        to="/verify-email"
        reason={user.accountDeletionPending ? 'deletion-recovery' : 'email-unverified'}
      />
    );
  if (needsProfileSetup(user)) return <AuthRedirect to={PROFILE_SETUP_ROUTE} reason="profile-setup" state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;
  return <Outlet />;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const cachedUser = authSessionService.getCachedUser();
  // Cache is a rendering hint, never proof that this document's Firebase
  // identity, profile and verification decision have finished resolving.
  const [session, setSession] = useState<AuthContextType>({
    user: null,
    loading: true,
    error: null,
  });
  const { user, loading } = session;
  useScrollDiagnosticState('AuthProvider', () => ({
    userId: user?.id,
    userReference: scrollDiagnosticIdentity(user),
    loading,
    cachedUserId: cachedUser?.id,
  }));

  useEffect(() => {
    const unsubscribe = authSessionService.subscribe((updatedUser, state) => {
      const next = {
        user: updatedUser,
        loading: state?.loading ?? false,
        error: state?.error ?? null,
      };
      setSession((previous) =>
        previous.user === next.user && previous.loading === next.loading && previous.error === next.error
          ? previous
          : next,
      );
    });

    return () => {
      unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={session}>{children}</AuthContext.Provider>;
};

/** Covers public routes too: pending members cannot mount the app shell. */
export function EmailVerificationBoundary({ children }: { children: React.ReactNode }) {
  const { user, loading, error } = useAuth();
  const location = useLocation();
  // Preserve active auth forms during create-user/profile-write and sign-in.
  // Protected/public member shells must not mount while identity is pending.
  if (loading && !['/login', '/signup', '/reset-password'].includes(location.pathname)) return <AuthLoadingScreen />;
  if (error) return <AuthRecoveryScreen />;
  if (needsAccountAction(user) && location.pathname !== '/verify-email') {
    if (loading) return <AuthLoadingScreen />;
    return (
      <AuthRedirect
        to="/verify-email"
        reason={user?.accountDeletionPending ? 'deletion-recovery' : 'email-unverified'}
      />
    );
  }
  // Auth forms stay mounted until their sign-in handler can preserve its return
  // destination. All other entry points resume unfinished Google profile setup.
  if (!loading && user && !needsAccountAction(user) && needsProfileSetup(user)
      && !['/login', '/signup', '/verify-email', '/reset-password', PROFILE_SETUP_ROUTE].includes(location.pathname)) {
    return <AuthRedirect to={PROFILE_SETUP_ROUTE} reason="profile-setup" state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;
  }
  return <>{children}</>;
}
