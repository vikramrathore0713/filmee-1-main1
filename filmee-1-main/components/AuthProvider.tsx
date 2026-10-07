import React, { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { User } from '../types';
import { authSessionService } from '../services/authSessionService';
import { Loader2 } from 'lucide-react';
import { Logo } from './Logo';
import { useScrollDiagnosticState } from './ScrollDiagnostics';
import { needsEmailVerification } from '../utils/emailVerification';
import { scrollDiagnosticIdentity } from '../utils/scrollDiagnostics';

interface AuthContextType {
  user: User | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({ user: null, loading: true });

export const useAuth = () => useContext(AuthContext);

function AuthLoadingScreen() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-foreground" role="status" aria-live="polite">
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

/** Central guard for every signed-in route. */
export function AuthenticatedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <AuthLoadingScreen />;

  if (!user) {
    // Older Home Screen installations may retain `/home` as their captured
    // launch URL even after the web manifest moves to `/`. Treat that one
    // protected entry point as a public-app launch so signed-out members see
    // Filmee's landing experience instead of being stranded on Sign in.
    if (location.pathname === '/home') {
      return <Navigate to="/" replace />;
    }

    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    );
  }

  if (needsEmailVerification(user)) return <Navigate to="/verify-email" replace />;
  return <Outlet />;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const cachedUser = authSessionService.getCachedUser();
  const [user, setUser] = useState<User | null>(cachedUser);
  const [loading, setLoading] = useState(!cachedUser);
  useScrollDiagnosticState('AuthProvider', () => ({ userId: user?.id, userReference: scrollDiagnosticIdentity(user), loading, cachedUserId: cachedUser?.id }));

  useEffect(() => {
    const unsubscribe = authSessionService.subscribe((updatedUser) => {
      setUser(updatedUser);
      setLoading(false);
    });
    
    return () => {
      unsubscribe();
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

/** Covers public routes too: pending members cannot mount the app shell. */
export function EmailVerificationBoundary({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (needsEmailVerification(user) && location.pathname !== '/verify-email') {
    if (loading) return <AuthLoadingScreen />;
    return <Navigate to="/verify-email" replace />;
  }
  return <>{children}</>;
}
