import React from 'react';
import { useLocation } from 'react-router-dom';

export function TmdbAttribution() {
  const location = useLocation();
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
      <div className="tmdb-attribution__content mx-auto max-w-3xl text-[10px] leading-4 text-slate-500 sm:text-[11px]">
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
      </div>
    </footer>
  );
}
