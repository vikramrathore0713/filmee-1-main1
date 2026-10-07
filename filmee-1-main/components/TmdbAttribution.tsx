import React from 'react';
import { useLocation } from 'react-router-dom';
import { PrivacyModal } from './PrivacyModal';
import { TermsModal } from './TermsModal';

export function TmdbAttribution() {
  const location = useLocation();
  const [showPrivacy, setShowPrivacy] = React.useState(false);
  const [showTerms, setShowTerms] = React.useState(false);
  const showsLegal = location.pathname === '/' || location.pathname === '/login';
  const showsPublicEntryCredits = location.pathname === '/'
    || location.pathname === '/login'
    || location.pathname === '/signup'
    || location.pathname === '/reset-password';

  // Keep this intentionally quiet: attribution remains available without
  // competing with the landing or account actions.
  if (!showsPublicEntryCredits) return null;

  return (
    <footer
      className="tmdb-attribution dark relative z-10 bg-transparent px-4 pb-[env(safe-area-inset-bottom)] pt-0.5 text-center"
      aria-label="Movie data credit"
    >
      <div className="tmdb-attribution__content mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-x-3 text-[10px] leading-4 text-slate-500 sm:text-[11px]">
        <span>
        Movie data from{' '}
        <a
          href="https://www.themoviedb.org"
          target="_blank"
          rel="noreferrer"
          className="rounded-sm text-slate-400 underline decoration-slate-600 underline-offset-2 hover:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
          aria-label="Visit The Movie Database website"
        >
          TMDB
        </a>
        . Filmee is not endorsed or certified by TMDB.
        </span>
        {showsLegal && <div className="flex items-center gap-1">
          <button type="button" onClick={() => setShowPrivacy(true)} aria-haspopup="dialog" className="inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-[11px] font-medium text-slate-400 underline decoration-slate-600 underline-offset-4 transition-colors hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400">
            Privacy Policy
          </button>
          <button type="button" onClick={() => setShowTerms(true)} aria-haspopup="dialog" className="inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-[11px] font-medium text-slate-400 underline decoration-slate-600 underline-offset-4 transition-colors hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400">
            Terms of Service
          </button>
        </div>}
      </div>
      {showsLegal && <PrivacyModal isOpen={showPrivacy} onClose={() => setShowPrivacy(false)} />}
      {showsLegal && <TermsModal isOpen={showTerms} onClose={() => setShowTerms(false)} />}
    </footer>
  );
}
