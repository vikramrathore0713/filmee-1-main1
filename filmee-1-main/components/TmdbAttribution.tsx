import React from 'react';

export function TmdbAttribution() {
  return (
    <footer
      className="relative z-10 border-t border-border/50 bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 text-foreground"
      aria-labelledby="data-credits-heading"
    >
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-2 text-center sm:flex-row sm:justify-between sm:text-left">
        <div>
          <h2 id="data-credits-heading" className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Filmee data credits
          </h2>
          <p className="mt-1 max-w-2xl text-[11px] leading-4 text-muted-foreground sm:text-xs">
            This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </div>

        <a
          href="https://www.themoviedb.org"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center rounded-lg px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          aria-label="Visit The Movie Database website"
        >
          <img src="/tmdb-logo.svg" alt="TMDB" className="h-auto w-24 sm:w-28" />
        </a>
      </div>
    </footer>
  );
}
