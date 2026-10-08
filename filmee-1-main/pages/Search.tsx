import { openTitle } from '../utils/titleNavigation';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import React, { useState, useEffect, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Search as SearchIcon, Star, Calendar, Film, User, AlertCircle, RefreshCw } from "lucide-react";
import { Input, Button } from "../components/ui";
import { Logo } from "../components/Logo";
import { mockDb, TMDB_IMAGE_BASE, TMDB_BACKDROP_BASE } from "../mockDb";
import { searchCatalogue, type CatalogueSearchPage } from "../services/catalogueSearch";
import { motion, useReducedMotion } from "framer-motion";
import { Movie } from "../types";
import { useSessionViewState } from "../utils/useSessionViewState";

interface SearchViewState {
  results: Movie[];
  currentPage: number;
  totalPages: number;
  complete: boolean;
}

function isSearchViewState(value: unknown): value is SearchViewState {
  if (!value || typeof value !== 'object') return false;
  const view = value as SearchViewState;
  return Array.isArray(view.results) && view.results.every(item => item && typeof item.id === 'string' && typeof item.title === 'string')
    && Number.isInteger(view.currentPage) && view.currentPage > 0
    && Number.isInteger(view.totalPages) && view.totalPages >= 0 && typeof view.complete === 'boolean';
}

export default function SearchPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialQuery = searchParams.get("q") || "";

  const [query, setQuery] = useState(initialQuery);
  const [searchView, setSearchView] = useSessionViewState<SearchViewState>(
    `search:v2:${mockDb.currentUser?.id ?? 'guest'}:${initialQuery}`,
    { results: [], currentPage: 1, totalPages: 0, complete: false },
    isSearchViewState,
  );
  const { results, currentPage, totalPages } = searchView;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [refining, setRefining] = useState(false);
  const [filter, setFilter] = useSessionViewState<'all' | 'movie' | 'tv' | 'person'>(`search:v2:${mockDb.currentUser?.id ?? 'guest'}:${initialQuery}:filter`, 'all', (value): value is 'all' | 'movie' | 'tv' | 'person' => ['all', 'movie', 'tv', 'person'].includes(String(value)));
  const reducedMotion = useReducedMotion();
  const visibleResults = results.filter(item => filter === 'all' || item.media_type === filter);
  const searchRequestRef = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  useNetworkRevalidation(() => {
    if (initialQuery && (!searchView.complete || error)) void performSearch(initialQuery, 1);
  });

  useEffect(() => {
    searchRequestRef.current += 1;
    setQuery(initialQuery);
    setLoading(false);
    setRefining(false);
    setError(false);
    if (initialQuery && (!results.length || !searchView.complete)) performSearch(initialQuery, 1);
    return () => {
      searchRequestRef.current += 1;
      activeRequest.current?.abort();
    };
  }, [initialQuery]);

  const performSearch = async (searchTerm: string, page: number) => {
    if (!searchTerm.trim()) return;

    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const requestId = ++searchRequestRef.current;
    const previousResults = page === 1 ? [] : results;
    setLoading(results.length === 0 || page > 1);
    setRefining(page === 1);
    setError(false);
    const publish = (data: CatalogueSearchPage, complete = false) => {
      const rawResults = data.results;
      const mappedResults: Movie[] = rawResults
        .filter((r: any) => r.media_type === 'movie' || r.media_type === 'tv' || r.media_type === 'person')
        .map((r: any): Movie | null => {
          try {
            const isMovie = r.media_type === 'movie';
            const isPerson = r.media_type === 'person';

            // Handle Person
            if (isPerson) {
              const popularity = typeof r.popularity === 'number' ? r.popularity : 0;
              return {
                id: String(r.id),
                title: r.name || "Unknown Person",
                poster: r.profile_path ? `${TMDB_IMAGE_BASE}${r.profile_path}` : "",
                synopsis: `Known for: ${r.known_for_department || 'Unknown'}`,
                media_type: 'person' as const,
                rating: Number(popularity.toFixed(0)),
              };
            }

            // Handle Movie/TV
            const title = isMovie ? r.title : (r.name || r.title);
            const releaseDate = isMovie ? r.release_date : r.first_air_date;
            const voteAverage = typeof r.vote_average === 'number' ? r.vote_average : 0;

            return {
              id: String(r.id),
              title: title || "Unknown Title",
              year: releaseDate ? parseInt(releaseDate.split('-')[0], 10) : undefined,
              poster: r.poster_path ? `${TMDB_IMAGE_BASE}${r.poster_path}` : "",
              backdrop: r.backdrop_path ? `${TMDB_BACKDROP_BASE}${r.backdrop_path}` : "",
              synopsis: r.overview || "No synopsis available.",
              rating: voteAverage > 0 && (r.vote_count === undefined || r.vote_count > 0) ? Number((voteAverage / 2).toFixed(1)) : undefined,
              media_type: isMovie ? 'movie' as const : 'tv' as const,
              searchContext: r.search_context_person ? `With ${r.search_context_person}` : undefined,
            };
          } catch (e) {
            console.warn("Error mapping search result item:", r, e);
            return null;
          }
        })
        .filter((item): item is Movie => item !== null);

      if (requestId !== searchRequestRef.current) return;

      const seen = new Set<string>();
      setSearchView({
        results: [...previousResults, ...mappedResults].filter(item => {
          const key = `${item.media_type}:${item.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }),
        totalPages: data.totalPages,
        currentPage: data.lastPage,
        complete,
      });
      if (mappedResults.length || page > 1) setLoading(false);
    };
    try {
      const data = await searchCatalogue(searchTerm, { startPage: page, pages: page === 1 ? 3 : 1, signal: controller.signal, onResults: publish });
      if (requestId === searchRequestRef.current) publish(data, true);
    } catch (error) {
      if (requestId !== searchRequestRef.current || controller.signal.aborted) return;
      console.error("Search failed", error);
      setError(true);
    } finally {
      if (requestId === searchRequestRef.current) { setLoading(false); setRefining(false); }
    }
  };

  const loadMore = () => {
    if (currentPage < totalPages) {
      performSearch(initialQuery, currentPage + 1);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      navigate(`/search?q=${encodeURIComponent(query)}`);
    }
  };

  const handleItemClick = (item: Movie) => {
    if (item.media_type === 'person') {
      navigate(`/person/${item.id}`);
    } else {
      openTitle(navigate, item);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-background pb-32 text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-background pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-3 px-5 py-2.5 sm:gap-5 sm:px-8">
          <button type="button" onClick={() => navigate('/home')} className="shrink-0 rounded-lg p-1.5 transition-[transform,background-color] ease-out [transition-duration:120ms] hover:bg-muted active:scale-[0.98]" aria-label="Go to Filmee home">
            <span className="sm:hidden"><Logo size="h-9" compact /></span>
            <span className="hidden sm:block"><Logo size="h-9" /></span>
          </button>

          <form onSubmit={handleSearchSubmit} className="group relative ml-auto w-full max-w-xl" role="search">
            <label htmlFor="search-page-input" className="sr-only">Search films, series, and people</label>
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 z-10 h-[1.05rem] w-[1.05rem] -translate-y-1/2 text-muted-foreground transition-[color,transform] duration-200 group-focus-within:scale-105 group-focus-within:text-foreground" strokeWidth={1.95} />
            <Input
              id="search-page-input"
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              placeholder="Search films, series, people"
              className="h-12 w-full rounded-full border-border/80 bg-muted/45 pl-11 pr-14 text-sm font-medium text-foreground shadow-[inset_0_1px_2px_rgba(0,0,0,0.035)] transition-[border-color,background-color,box-shadow] duration-200 placeholder:text-muted-foreground/75 hover:border-foreground/15 hover:bg-muted/60 focus-visible:border-primary/35 focus-visible:bg-surface-raised focus-visible:ring-[3px] focus-visible:ring-primary/[0.08] sm:text-base"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="submit" className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-foreground/80 bg-foreground text-background shadow-sm transition-[transform,background-color,box-shadow] duration-150 hover:bg-foreground/85 hover:shadow-md active:scale-[0.93] focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background" aria-label="Submit search">
              <SearchIcon className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
            </button>
          </form>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-5 pb-10 pt-8 outline-none sm:px-8 sm:pt-10" aria-busy={loading}>
        <section className="mb-7 flex flex-col gap-3 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              {loading && currentPage === 1 ? 'Searching' : initialQuery ? 'Search results' : 'Search'}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              {initialQuery ? `Results for “${initialQuery}”` : 'Find films, series, and people.'}
            </p>
          </div>
          {!loading && results.length > 0 && (
            <div className="shrink-0 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-xs font-semibold text-muted-foreground" aria-live="polite">
              {results.length} {results.length === 1 ? 'result' : 'results'} loaded
            </div>
          )}
        </section>

        <p className="mb-4 text-xs leading-5 text-muted-foreground">Try a title with an actor, like “King SRK” or “Mission Impossible Tom Cruise”.</p>
        <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter search results">
          {([['all', 'All'], ['movie', 'Movies'], ['tv', 'Series'], ['person', 'People']] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`pressable min-h-11 rounded-full border px-4 text-sm font-semibold ${filter === value ? 'border-primary/40 bg-primary/15 text-foreground' : 'border-border bg-card text-muted-foreground'}`}>{label}</button>
          ))}
        </div>
        {refining && results.length > 0 && <p role="status" className="mb-4 text-xs text-muted-foreground">Finding closer matches…</p>}

        {error ? (
          <section className="mx-auto flex min-h-72 max-w-xl flex-col items-center justify-center rounded-xl border border-border bg-card p-8 text-center" role="alert">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-red-500/20 bg-red-500/10 text-red-400"><AlertCircle className="h-6 w-6" /></span>
            <h2 className="text-xl font-bold">Search is temporarily unavailable</h2>
            <p className="mb-6 mt-2 max-w-sm text-sm leading-6 text-muted-foreground">We couldn’t connect to the movie catalogue. Check your connection and try again.</p>
            <Button onClick={() => performSearch(initialQuery, 1)} className="min-h-11 gap-2 rounded-lg px-5 transition-transform ease-out [transition-duration:120ms] active:scale-[0.98]">
              <RefreshCw className="h-4 w-4" /> Retry search
            </Button>
          </section>
        ) : loading && currentPage === 1 && results.length === 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5" aria-label="Loading search results">
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className="overflow-hidden rounded-xl border border-border bg-card">
                <div className="aspect-[2/3] animate-pulse bg-muted" />
                <div className="space-y-2 p-3.5"><div className="h-4 w-4/5 animate-pulse rounded-full bg-muted" /><div className="h-3 w-2/5 animate-pulse rounded-full bg-muted" /></div>
              </div>
            ))}
          </div>
        ) : results.length === 0 ? (
          <section className="mx-auto flex min-h-80 max-w-2xl flex-col items-center justify-center rounded-xl border border-border bg-card p-8 text-center">
            <span className="mb-5 flex h-14 w-14 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
              <Film className="h-7 w-7" />
            </span>
            <h2 className="text-xl font-bold">{initialQuery ? 'No matches found' : 'Search the catalogue'}</h2>
            <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
              {initialQuery ? `We couldn’t find anything matching “${initialQuery}”. Try a broader title, performer, or keyword.` : 'Use the field above to find movies, shows, actors, and directors.'}
            </p>
            {initialQuery && <Button variant="outline" className="mt-6 min-h-11 rounded-lg transition-transform ease-out [transition-duration:120ms] active:scale-[0.98]" onClick={() => { setQuery(''); navigate('/home'); }}>Return home</Button>}
          </section>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
              {visibleResults.map((item, i) => (
                <motion.button
                  type="button"
                  key={`${item.media_type}-${item.id}`}
                  initial={false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.15, delay: reducedMotion ? 0 : Math.min(i, 4) * 0.02 }}
                  onClick={() => handleItemClick(item)}
                  data-poster-pressable={item.media_type !== 'person' || undefined}
                  data-detail-path={`/${item.media_type === 'person' ? 'person' : item.media_type === 'tv' ? 'tv' : 'movie'}/${item.id}`}
                  className={`group flex min-w-0 text-left transition-transform ease-out [transition-duration:120ms] ${item.media_type === 'person' ? 'active:scale-[0.985]' : ''} ${item.media_type === 'person' ? 'col-span-full items-center gap-4 rounded-xl border border-border bg-card p-3 sm:p-4' : 'h-full flex-col'}`}
                  aria-label={`Open ${item.title}${item.media_type === 'person' ? ' profile' : ' details'}`}
                >
                  <span className={`relative block overflow-hidden rounded-xl ${item.media_type === 'person' ? 'h-20 w-16 shrink-0 sm:h-24 sm:w-20' : 'aspect-[2/3] w-full'} border border-border/70 bg-muted shadow-[0_8px_24px_rgba(0,0,0,0.08)] transition-[transform,border-color,box-shadow] duration-200 group-hover:-translate-y-0.5 group-hover:border-foreground/20 group-hover:shadow-[0_12px_30px_rgba(0,0,0,0.14)] group-focus-visible:ring-2 group-focus-visible:ring-primary group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background`}>
                    {item.poster ? (
                      <img src={item.poster} alt="" className={`h-full w-full object-cover ${item.media_type === 'person' ? 'object-top' : ''}`} loading="lazy" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground">
                        {item.media_type === 'person' ? <User className="h-9 w-9" /> : <Film className="h-9 w-9" />}
                      </span>
                    )}
                    {item.media_type !== 'person' && <span className="absolute left-2.5 top-2.5 rounded-md border border-slate-400/20 bg-slate-950/85 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-50">
                      {item.media_type === 'tv' ? 'Series' : 'Film'}
                    </span>}
                    {item.media_type !== 'person' && typeof item.rating === 'number' && (
                      <span className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-md border border-slate-400/20 bg-slate-950/85 px-2 py-1 text-[10px] font-bold text-slate-50">
                        <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" aria-hidden="true" /> {item.rating}/5
                      </span>
                    )}
                  </span>
                  <span className={`relative z-10 flex w-full min-w-0 flex-col px-0.5 pb-1 ${item.media_type === 'person' ? 'gap-1' : 'min-h-20 pt-2.5'}`}>
                    {item.media_type === 'person' && <span className="text-[10px] font-bold uppercase tracking-wider text-primary">Person</span>}
                    <span className="line-clamp-2 text-sm font-bold leading-5 text-foreground sm:text-base">{item.title}</span>
                    {item.media_type === 'person' ? (
                      <span className="mt-1 line-clamp-1 text-xs text-muted-foreground">{item.synopsis || 'Film personality'}</span>
                    ) : (
                      <>
                        {item.searchContext && <span className="mt-1 truncate text-xs font-semibold text-primary">{item.searchContext}</span>}
                        <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><Calendar className="h-3 w-3" /> {item.year || 'TBA'}</span>
                      </>
                    )}
                  </span>
                </motion.button>
              ))}
            </div>

            {visibleResults.length === 0 && results.length > 0 && <div className="rounded-xl border border-border p-8 text-center text-sm text-muted-foreground">No {filter === 'movie' ? 'movies' : filter === 'tv' ? 'series' : 'people'} in the loaded results. Try another filter or load more results.</div>}
            {loading && currentPage > 1 && (
              <div className="mt-10 flex items-center justify-center gap-3 text-sm font-semibold text-muted-foreground" role="status">
                <RefreshCw className="h-5 w-5 animate-spin" /> Loading more titles
              </div>
            )}

            {!loading && currentPage < totalPages && (
              <div className="mt-10 flex justify-center">
                <Button onClick={loadMore} variant="outline" className="min-h-11 min-w-52 rounded-lg border-border bg-card px-6 transition-transform ease-out [transition-duration:120ms] active:scale-[0.98]">Load more results</Button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
