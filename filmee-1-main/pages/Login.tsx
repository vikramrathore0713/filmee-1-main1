import {personalDestination} from '../utils/personalIntent';
import {predictAuthDestination,cancelPredictIntent,confirmPredictAuthentication} from '../utils/predictDraft';
import {interestAuthDestination,cancelInterestIntent,confirmInterestAuthentication} from '../utils/interestIntent';
import { navigateBackOrHome } from '../utils/navigation';
import React, { useEffect, useRef, useState } from "react";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { Input } from "../components/ui";
import { Logo } from "../components/Logo";
import { mockDb } from "../mockDb";
import { ArrowRight, ChevronLeft, Eye, EyeOff, Loader2, LockKeyhole, Mail, UserRound } from "lucide-react";
import { getCurrentMovieShowcase } from "../services/movieCatalogService";
import { AuthShell } from "../components/AuthShell";
import { getUserFacingError } from "../utils/userFacingError";
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { useGoogleSignIn } from '../utils/useGoogleSignIn';
import "../src/styles/login.css";

const getTmdbArtwork = (url: string, size: 'w780' | 'w1280' = 'w1280') =>
  url.replace(/\/t\/p\/(?:w\d+|original)\//, `/t/p/${size}/`);

const PUBLIC_LANDING_ROUTE = '/';

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const [isResetMode, setIsResetMode] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const requestPendingRef = useRef(false);
  const google = useGoogleSignIn(requestPendingRef, setIsLoading, setError);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const [artworkUrl, setArtworkUrl] = useState("");

  const handleReturnToLanding = () => {
    const predictionReturn=predictAuthDestination();
    if(predictionReturn){cancelPredictIntent();navigate(predictionReturn,{replace:true});return;}
    const interestReturn=interestAuthDestination();
    if(interestReturn){cancelInterestIntent();navigate(interestReturn,{replace:true});return;}
    navigateBackOrHome(navigate, PUBLIC_LANDING_ROUTE);
  };

  useEffect(() => {
    let isActive = true;

    getCurrentMovieShowcase()
      .then((movies) => {
        const currentBackdrop = movies.find((movie) => movie.backdrop)?.backdrop;
        if (isActive && currentBackdrop) {
          setArtworkUrl(getTmdbArtwork(currentBackdrop));
        }
      })
      .catch(() => {
        // The owned background treatment remains usable when live artwork is unavailable.
      });

    return () => {
      isActive = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requestPendingRef.current) return;
    requestPendingRef.current = true;
    setError("");
    setIsLoading(true);

    // Input Sanitization
    const sanitizedIdentifier = identifier.trim();

    if (!sanitizedIdentifier) {
      setError("Please enter your email or username");
      requestPendingRef.current = false;
      setIsLoading(false);
      return;
    }

    if (!password) {
      setError("Please enter your password");
      requestPendingRef.current = false;
      setIsLoading(false);
      return;
    }

    try {
      await mockDb.login(sanitizedIdentifier, password);
      confirmPredictAuthentication();
      confirmInterestAuthentication(mockDb.currentUser?.id);
      const routeState = location.state as { from?: unknown; returnTo?: unknown } | null;
      const requestedPath = routeState?.from ?? routeState?.returnTo ?? personalDestination() ?? predictAuthDestination() ?? interestAuthDestination();
      const destination = typeof requestedPath === 'string' && requestedPath.startsWith('/') && !requestedPath.startsWith('//')
        ? requestedPath
        : '/home';
      navigate(destination, { replace: true });
    } catch (err: any) {
      setError(getUserFacingError(err, "We could not sign you in. Please try again."));
    } finally {
      requestPendingRef.current = false;
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requestPendingRef.current) return;
    requestPendingRef.current = true;
    setError("");
    setResetMessage("");
    setIsLoading(true);

    const sanitizedEmail = resetEmail.trim();

    if (!sanitizedEmail) {
      setError("Please enter your email");
      requestPendingRef.current = false;
      setIsLoading(false);
      return;
    }

    try {
      await mockDb.sendPasswordReset(sanitizedEmail);
      setResetMessage("Password reset email sent! Check your inbox.");
    } catch (err: any) {
      setError(getUserFacingError(err, "We could not send the reset email. Please try again."));
    } finally {
      requestPendingRef.current = false;
      setIsLoading(false);
    }
  };

  return (
    <AuthShell layout="login" className="auth-cinematic-login">
      <div className="auth-login-hero" aria-hidden="true">
        {artworkUrl ? (
          <img
            src={artworkUrl}
            srcSet={`${getTmdbArtwork(artworkUrl, 'w780')} 780w, ${getTmdbArtwork(artworkUrl, 'w1280')} 1280w`}
            sizes="100vw"
            alt=""
            width="1280"
            height="720"
            className="auth-login-artwork"
            loading="eager"
            decoding="async"
            fetchPriority="high"
          />
        ) : null}
        <div className="auth-login-artwork-shade" />
      </div>

      <header className="auth-login-masthead auth-signin-masthead" aria-label="Filmee sign-in">
        <button type="button" onClick={handleReturnToLanding} className="auth-login-back" aria-label="Back to landing page">
          <ChevronLeft size={23} strokeWidth={1.7} aria-hidden="true" />
          <span>Back</span>
        </button>
        <div className="auth-login-brand">
          <Logo size="h-9" compact />
          <span className="auth-login-wordmark" aria-hidden="true">
            <span>FILMEE</span>
            <span className="auth-login-tagline">SOCIAL CINEMA</span>
          </span>
        </div>
      </header>

      <main className="auth-login-main">
        <section className="auth-login-content" aria-labelledby="login-heading">
          <h1 className="auth-login-heading" id="login-heading">
            {isResetMode ? <>Reset your <span>password.</span></> : <>Sign in to <span>Filmee.</span></>}
          </h1>
          <p className="auth-login-description">
            {isResetMode ? "Enter the email connected to your account. We'll send you a reset link." : 'Return to your films, reviews, and conversations.'}
          </p>

          {isResetMode ? (
            <form onSubmit={handleResetPassword} className="auth-login-form">
              <div className="auth-login-field">
                <label htmlFor="reset-email">Email address</label>
                <div className="auth-login-input-wrap">
                  <Mail className="auth-login-input-icon" size={20} strokeWidth={1.6} aria-hidden="true" />
                  <Input id="reset-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} className="auth-login-input" aria-describedby={error ? 'login-error' : undefined} required />
                </div>
              </div>
              {error && <p id="login-error" role="alert" className="auth-login-error">{error}</p>}
              {resetMessage && <p role="status" className="auth-login-success">{resetMessage}</p>}
              <button type="submit" className="auth-login-submit" disabled={isLoading} aria-busy={isLoading}>
                {isLoading && <Loader2 className="auth-login-spinner" size={19} aria-hidden="true" />}
                <span>{isLoading ? 'Sending' : 'Send reset link'}</span>
                {!isLoading && <ArrowRight size={19} strokeWidth={1.7} aria-hidden="true" />}
              </button>
              <button type="button" onClick={() => { setIsResetMode(false); setError(''); setResetMessage(''); }} className="auth-login-text-link auth-login-return">
                Back to sign in
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="auth-login-form">
              <GoogleSignInButton onClick={() => void google.signIn()} disabled={isLoading} loading={google.loading} status={google.status} />
              <div className="auth-login-field">
                <label htmlFor="login-identifier">Email or username</label>
                <div className="auth-login-input-wrap">
                  <UserRound className="auth-login-input-icon" size={20} strokeWidth={1.6} aria-hidden="true" />
                  <Input id="login-identifier" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="you@example.com or @username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="auth-login-input" aria-describedby={error ? 'login-error' : undefined} required />
                </div>
              </div>
              <div className="auth-login-field">
                <label htmlFor="login-password">Password</label>
                <div className="auth-login-input-wrap">
                  <LockKeyhole className="auth-login-input-icon" size={20} strokeWidth={1.6} aria-hidden="true" />
                  <Input ref={passwordInputRef} id="login-password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} className="auth-login-input auth-login-password" aria-describedby={error ? 'login-error' : undefined} required />
                  <button
                    type="button"
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setShowPassword((visible) => !visible);
                      passwordInputRef.current?.focus({ preventScroll: true });
                    }}
                    className="auth-login-visibility"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    aria-controls="login-password"
                  >
                    {showPassword ? <EyeOff size={21} strokeWidth={1.7} aria-hidden="true" /> : <Eye size={21} strokeWidth={1.7} aria-hidden="true" />}
                  </button>
                </div>
                <button type="button" onClick={() => { setIsResetMode(true); setError(''); }} className="auth-login-text-link auth-login-forgot">Forgot password?</button>
              </div>
              {error && <p id="login-error" role="alert" className="auth-login-error">{error}</p>}
              <button type="submit" className="auth-login-submit" disabled={isLoading} aria-busy={isLoading}>
                {isLoading && <Loader2 className="auth-login-spinner" size={19} aria-hidden="true" />}
                <span>{isLoading ? 'Signing in' : 'Sign in'}</span>
                {!isLoading && <ArrowRight size={19} strokeWidth={1.7} aria-hidden="true" />}
              </button>
            </form>
          )}

          {!isResetMode && (
            <p className="auth-login-signup">
              <span>New to Filmee?</span> <Link to="/signup" state={location.state} className="auth-login-text-link">Create an account</Link>
            </p>
          )}
        </section>
      </main>
    </AuthShell>
  );
}
