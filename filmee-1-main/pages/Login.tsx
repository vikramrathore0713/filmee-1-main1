import { navigateBackOrHome } from '../utils/navigation';
import React, { useEffect, useRef, useState } from "react";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { Button, Input } from "../components/ui";
import { Logo } from "../components/Logo";
import { mockDb } from "../mockDb";
import { motion } from "framer-motion";
import { ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { getCurrentMovieShowcase } from "../services/movieCatalogService";
import { AuthShell } from "../components/AuthShell";
import { getUserFacingError } from "../utils/userFacingError";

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
  const [artworkUrl, setArtworkUrl] = useState("");

  const handleReturnToLanding = () => {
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
      const routeState = location.state as { from?: unknown; returnTo?: unknown } | null;
      const requestedPath = routeState?.from ?? routeState?.returnTo;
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
    <AuthShell layout="login" className="bg-[#0b0a0f] text-[#f4efe5]">
      <div className="auth-login-hero pointer-events-none absolute inset-x-0 top-0 aspect-video overflow-hidden bg-[#0b0a0f] lg:hidden" aria-hidden="true">
        {artworkUrl ? (
          <img
            src={artworkUrl}
            srcSet={`${getTmdbArtwork(artworkUrl, 'w780')} 780w, ${getTmdbArtwork(artworkUrl, 'w1280')} 1280w`}
            sizes="100vw"
            alt=""
            width="1280"
            height="720"
            className="h-full w-full object-contain object-top saturate-[0.88]"
            loading="eager"
            decoding="async"
            fetchPriority="high"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b0a0f]/15 via-transparent to-[#0b0a0f]" />
        <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-[#0b0a0f] via-[#0b0a0f]/75 to-transparent" />
      </div>

      <div className="pointer-events-none fixed inset-y-0 left-0 hidden w-[calc(100%_-_27rem)] min-w-[56%] overflow-hidden bg-[#0b0a0f] lg:block" aria-hidden="true">
        {artworkUrl ? (
          <img
            src={artworkUrl}
            srcSet={`${getTmdbArtwork(artworkUrl, 'w780')} 780w, ${getTmdbArtwork(artworkUrl, 'w1280')} 1280w`}
            sizes="(min-width: 1024px) calc(100vw - 27rem), 100vw"
            alt=""
            width="1280"
            height="720"
            className="h-full w-full object-cover object-center saturate-[0.9]"
            loading="eager"
            decoding="async"
            fetchPriority="high"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0b0a0f]/10 via-[#0b0a0f]/5 to-[#0b0a0f]" />
        <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-[#0b0a0f]/80 to-transparent" />
      </div>

      <header
        className="auth-login-masthead auth-signin-masthead fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-3 bg-gradient-to-b from-[#0b0a0f]/95 via-[#0b0a0f]/55 to-transparent px-3 pb-5 pt-[calc(env(safe-area-inset-top)+0.75rem)] sm:px-5 sm:pb-6 sm:pt-[calc(env(safe-area-inset-top)+1.25rem)]"
        aria-label="Filmee sign-in"
      >
        <Button type="button" variant="ghost" onClick={handleReturnToLanding} className="h-11 shrink-0 gap-2 rounded-full border border-white/10 !bg-[#16131c]/90 px-4 text-xs text-[#aaa3b5] shadow-sm backdrop-blur-md hover:border-[#b8a4ff]/40 hover:!bg-[#1d1925] hover:text-[#f4efe5]" aria-label="Back to landing page">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
        </Button>

        <div className="rounded-full border border-white/[0.08] bg-[#131118]/80 px-3 py-1.5 shadow-sm backdrop-blur-md sm:px-3.5">
          <Logo size="h-9 sm:h-10" showTagline className="text-[14px] text-[#f5f1e8] sm:text-[15px]" />
        </div>
      </header>

      <motion.main
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="auth-login-main relative z-10 mx-auto grid w-full max-w-[92rem] items-start px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-[clamp(10.5rem,52vw,13rem)] sm:px-8 sm:pb-5 sm:pt-[min(40vw,20rem)] lg:min-h-[calc(100svh-1.25rem)] lg:grid-cols-[minmax(0,1fr)_minmax(22rem,25rem)] lg:items-center lg:gap-12 lg:px-12 lg:pb-[max(2rem,env(safe-area-inset-bottom))] lg:pt-[max(5rem,calc(env(safe-area-inset-top)+4rem))] xl:gap-20 xl:px-20"
      >
        <div className="hidden self-end pb-3 lg:block" aria-hidden="true">
          <div className="h-px w-16 bg-gradient-to-r from-[#b8a4ff] to-transparent" />
          <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.28em] text-white/55">Your cinema, remembered</p>
          <p className="mt-2 max-w-sm font-['Iowan_Old_Style','Palatino_Linotype','Book_Antiqua',Georgia,serif] text-3xl font-normal leading-tight tracking-[-0.035em] text-[#f4efe5] xl:text-4xl">Watch. Review. Remember.</p>
        </div>

        <section className="auth-login-card mx-auto w-full max-w-[25rem] rounded-[1.35rem] border border-white/[0.09] bg-[#121016]/95 p-4 shadow-[0_22px_60px_rgba(0,0,0,0.34)] backdrop-blur-xl sm:p-5 lg:mx-0 lg:justify-self-end" aria-labelledby="login-heading">
        <div>
          <div className="h-px w-9 bg-[#b8a4ff]" aria-hidden="true" />
          <p className="mt-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8f8799] sm:text-[11px]">{isResetMode ? 'Filmee account recovery' : 'Welcome back'}</p>
          <h1 className="mt-1 font-['Iowan_Old_Style','Palatino_Linotype','Book_Antiqua',Georgia,serif] text-[clamp(2rem,5vw,2.55rem)] font-normal leading-none tracking-[-0.045em] text-[#f4efe5]" id="login-heading">
            {isResetMode ? 'Reset your password.' : 'Sign in to Filmee.'}
          </h1>
          <p className="mt-1.5 text-[12px] leading-[1.15rem] text-[#9f98a9] sm:text-[13px]">
            {isResetMode ? "Enter the email connected to your account. We'll send you a reset link." : 'Return to your films, reviews, and conversations.'}
          </p>

          {isResetMode ? (
            <form onSubmit={handleResetPassword} className="auth-login-form mt-3.5 space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="reset-email" className="block text-xs font-semibold text-white/70">Email address</label>
                <Input id="reset-email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} className="h-11 rounded-[10px] border-white/10 !bg-[#141316] text-base text-white placeholder:text-white/30" required />
              </div>

              {error && <div role="alert" className="border-l-2 border-red-400 bg-red-400/8 px-4 py-3 text-sm text-red-200">{error}</div>}
              {resetMessage && <div role="status" className="border-l-2 border-green-400 bg-green-400/8 px-4 py-3 text-sm text-green-200">{resetMessage}</div>}

              <Button type="submit" className="h-11 w-full rounded-[10px] border border-[#a78bda]/70 !bg-[#8d72c2] text-sm font-bold !text-white shadow-none hover:!bg-[#9b7fd0]" disabled={isLoading} aria-busy={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {isLoading ? 'Sending' : 'Send reset link'}
              </Button>
              <button type="button" onClick={() => { setIsResetMode(false); setError(''); setResetMessage(''); }} className="inline-flex min-h-11 items-center text-xs font-semibold text-slate-400 underline underline-offset-4 hover:text-white">
                Back to sign in
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="auth-login-form mt-3.5 space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="login-identifier" className="block text-xs font-semibold text-white/70">Email or username</label>
                <Input id="login-identifier" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="you@example.com or @username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="h-11 rounded-[10px] border-white/10 !bg-[#141316] text-base text-white placeholder:text-white/30" required />
              </div>
              <div className="space-y-1.5">
                <div className="flex min-h-11 items-center justify-between">
                  <label htmlFor="login-password" className="text-xs font-semibold text-slate-300">Password</label>
                  <button type="button" onClick={() => { setIsResetMode(true); setError(''); }} className="inline-flex h-11 items-center px-1 text-xs font-semibold text-slate-400 underline underline-offset-4 hover:text-white">Forgot password?</button>
                </div>
                <div className="relative">
                  <Input id="login-password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 rounded-[10px] border-white/10 !bg-[#141316] pr-12 text-base text-white placeholder:text-white/30" required />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-400"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              {error && <div role="alert" className="border-l-2 border-red-400 bg-red-400/8 px-4 py-3 text-sm text-red-200">{error}</div>}

              <Button type="submit" className="h-11 w-full rounded-[10px] border border-[#a78bda]/70 !bg-[#8d72c2] text-sm font-bold !text-white shadow-none hover:!bg-[#9b7fd0]" disabled={isLoading} aria-busy={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {isLoading ? 'Signing in' : 'Sign in'}
              </Button>
            </form>
          )}

          {!isResetMode && (
            <p className="auth-login-signup mt-2.5 flex min-h-11 items-center border-t border-white/10 pt-1.5 text-xs text-slate-400 sm:text-sm">
              New to Filmee? <Link to="/signup" className="ml-1 inline-flex min-h-11 items-center font-semibold text-[#b8a4ff] underline underline-offset-4">Create an account</Link>
            </p>
          )}
        </div>
        </section>
      </motion.main>
    </AuthShell>
  );
}
