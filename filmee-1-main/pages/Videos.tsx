import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { AlertCircle, ArrowUpRight, Film, RefreshCw, Search, X } from "lucide-react";
import { FilmPoster } from "../components/FilmPoster";
import { Logo } from "../components/Logo";
import { TMDB_IMAGE_BASE } from "../mockDb";
import {
  fetchPopularWeek,
  PopularMediaType,
  PopularWeekTitle,
} from "../services/popularWeekService";
import { fetchUpcomingPopularMovies } from "../services/upcomingPopularService";

type PopularFilter = "all" | PopularMediaType | "upcoming";

const filters: Array<{ value: PopularFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Series" },
  { value: "upcoming", label: "Upcoming" },
];

const releaseFormatter = new Intl.DateTimeFormat('en-GB', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

function PosterSkeleton() {
  return (
    <div aria-hidden="true" className="popular-skeleton motion-safe:animate-pulse">
      <div className="popular-skeleton-poster" />
      <div className="popular-skeleton-title" />
      <div className="popular-skeleton-meta" />
    </div>
  );
}

function PopularPoster({ item, onOpen, showReleaseDate }: {
  item: PopularWeekTitle;
  onOpen: () => void;
  showReleaseDate?: boolean;
}) {
  const mediaLabel = item.mediaType === "tv" ? "Series" : "Movie";
  const reduceMotion = useReducedMotion();

  return (
    <article className="popular-title" data-rank={item.rank}>
      <motion.button
        type="button"
        onClick={onOpen}
        className="popular-poster-button"
        whileTap={reduceMotion ? undefined : { scale: 0.985 }}
        transition={{ duration: 0.12 }}
        aria-label={`Open ${item.title}, ${mediaLabel.toLowerCase()} details`}
      >
        <span className="popular-artwork">
          <FilmPoster
            src={`${TMDB_IMAGE_BASE}${item.posterPath}`}
            title={item.title}
            decorative
            eager={item.rank <= 6}
            className="popular-poster"
            imageClassName="popular-poster-image"
            sizes="(min-width: 1200px) 160px, (min-width: 900px) 18vw, (min-width: 640px) 23vw, 31vw"
          />
          <span className="popular-rank" data-leading={item.rank <= 3} aria-label={`Rank ${item.rank}`}>
            {String(item.rank).padStart(2, '0')}
          </span>
        </span>

        <span className="popular-poster-copy">
          <span className="popular-film-name">
            {item.title}
          </span>
          <span className="popular-film-meta">
            <span className="popular-film-context">
              {showReleaseDate && item.releaseDate
                ? <time dateTime={item.releaseDate}>{releaseFormatter.format(new Date(`${item.releaseDate}T00:00:00Z`))}</time>
                : <>{item.year}<span aria-hidden="true"> · </span>{mediaLabel}</>}
            </span>
            {!showReleaseDate && item.score !== null && (
              <span className="popular-score" aria-label={`Audience score ${item.score}%`}>{item.score}%</span>
            )}
          </span>
        </span>
      </motion.button>
    </article>
  );
}

export default function VideosPage() {
  const navigate = useNavigate();
  const [titles, setTitles] = useState<PopularWeekTitle[]>([]);
  const [filter, setFilter] = useState<PopularFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upcomingTitles, setUpcomingTitles] = useState<PopularWeekTitle[] | null>(null);
  const [upcomingLoading, setUpcomingLoading] = useState(true);
  const [upcomingError, setUpcomingError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const chartHeadingRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  const loadTitles = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);

    try {
      const nextTitles = await fetchPopularWeek(signal);
      if (!signal?.aborted) setTitles(nextTitles);
    } catch (loadError) {
      if (signal?.aborted) return;
      console.error("Failed to load this week's popular titles", loadError);
      setTitles([]);
      setError("Popular titles could not be loaded right now.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadTitles(controller.signal);
    return () => controller.abort();
  }, [loadTitles]);

  const loadUpcomingTitles = useCallback(async (signal?: AbortSignal) => {
    setUpcomingLoading(true);
    setUpcomingError(null);
    try {
      const nextTitles = await fetchUpcomingPopularMovies(signal);
      if (!signal?.aborted) setUpcomingTitles(nextTitles);
    } catch (loadError) {
      if (signal?.aborted) return;
      console.error("Failed to load upcoming movies", loadError);
      setUpcomingTitles([]);
      setUpcomingError("Upcoming movies could not be loaded right now.");
    } finally {
      if (!signal?.aborted) setUpcomingLoading(false);
    }
  }, []);

  const hasLoadedUpcoming = upcomingTitles !== null;
  useEffect(() => {
    if (filter !== "upcoming" || hasLoadedUpcoming) return;
    const controller = new AbortController();
    void loadUpcomingTitles(controller.signal);
    return () => controller.abort();
  }, [filter, hasLoadedUpcoming, loadUpcomingTitles]);

  const filteredTitles = useMemo(
    () => filter === "upcoming" ? upcomingTitles ?? []
      : filter === "all" ? titles : titles.filter((item) => item.mediaType === filter),
    [filter, titles, upcomingTitles],
  );
  const query = searchQuery.trim().toLocaleLowerCase();
  const visibleTitles = useMemo(() => filteredTitles.filter((item) => (
    !query || item.title.toLocaleLowerCase().includes(query)
  )), [filteredTitles, query]);
  const activeLoading = filter === "upcoming" ? upcomingLoading : loading;
  const activeError = filter === "upcoming" ? upcomingError : error;

  const performSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (searchQuery.trim()) navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  const selectFilter = (nextFilter: PopularFilter) => {
    setFilter(nextFilter);
    const heading = chartHeadingRef.current;
    const controls = controlsRef.current;
    if (!heading || !controls) return;
    const safeTop = parseFloat(getComputedStyle(controls).top) || 0;
    const chartTop = heading.getBoundingClientRect().top + window.scrollY - controls.offsetHeight - safeTop;
    if (window.scrollY > chartTop) {
      window.scrollTo({ top: Math.max(0, chartTop), behavior: reduceMotion ? 'instant' : 'smooth' });
    }
  };

  return (
    <div className="filmee-popular">
      <header className="popular-brand-bar">
        <button type="button" className="popular-brand" aria-label="Go to Filmee home" onClick={() => navigate('/home')}>
          <Logo size="h-6" compact />
          <span>FILMEE</span>
        </button>
        <span className="popular-edition">Discover</span>
      </header>

      <main className="popular-layout">
        <section aria-labelledby="popular-week-title" aria-busy={activeLoading}>
          <div className="popular-intro">
            <h1 id="popular-week-title">{filter === 'upcoming' ? 'Coming soon' : 'Popular'}</h1>
            <p>{filter === 'upcoming' ? 'The next films to look forward to.' : 'What’s having a moment in cinema.'}</p>
          </div>

          <div ref={controlsRef} className="popular-controls">
            <form onSubmit={performSearch} role="search" className="popular-search">
              <Search className="popular-search-icon" strokeWidth={1.7} aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                aria-label="Search popular titles"
                placeholder="Find a film or series"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Escape') setSearchQuery(''); }}
                autoComplete="off"
                enterKeyHint="search"
              />
              {searchQuery && (
                <button type="button" aria-label="Clear search" className="popular-search-clear" onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus({ preventScroll: true });
                }}>
                  <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                </button>
              )}
            </form>
            <div className="popular-filters" role="group" aria-label="Filter popular titles">
              {filters.map((option) => (
                <motion.button
                  type="button"
                  key={option.value}
                  className="popular-filter"
                  aria-pressed={filter === option.value}
                  onClick={() => selectFilter(option.value)}
                  whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                >
                  {option.label}
                  {filter === option.value && <span className="popular-filter-marker" aria-hidden="true" />}
                </motion.button>
              ))}
            </div>
          </div>

          <div ref={chartHeadingRef} className="popular-chart-heading">
            <span>{filter === 'upcoming' ? 'Next 3 months' : 'This week'}</span>
            <span className="popular-result-count" aria-live="polite" aria-atomic="true">
              {activeLoading ? 'Updating chart…' : `${visibleTitles.length} ${visibleTitles.length === 1 ? 'title' : 'titles'}`}
            </span>
          </div>

          <div className="popular-chart">
            {activeError && !activeLoading && (
              <div className="popular-state" role="alert">
                <AlertCircle className="h-6 w-6" aria-hidden="true" />
                <p className="popular-state-title">{activeError}</p>
                <p>Check your connection and try again.</p>
                <button
                  type="button"
                  onClick={() => void (filter === "upcoming" ? loadUpcomingTitles() : loadTitles())}
                  className="popular-state-action"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
                </button>
              </div>
            )}

            {!activeError && (
              <div className="popular-grid">
                {activeLoading
                  ? Array.from({ length: 12 }, (_, index) => <PosterSkeleton key={index} />)
                  : visibleTitles.map((item) => (
                      <PopularPoster
                        key={`${item.mediaType}-${item.id}`}
                        item={item}
                        showReleaseDate={filter === "upcoming"}
                        onOpen={() => navigate(`/${item.mediaType}/${item.id}`)}
                      />
                    ))}
              </div>
            )}

            {!activeLoading && !activeError && visibleTitles.length === 0 && (
              <div className="popular-state">
                {query ? <Search className="h-6 w-6" aria-hidden="true" /> : <Film className="h-6 w-6" aria-hidden="true" />}
                <h2 className="popular-state-title">{query ? 'No matches in this chart' : filter === "upcoming" ? "No upcoming movies to show" : "Nothing popular to show"}</h2>
                <p>
                  {query ? 'Try another title or explore all of FILMEE.' : filter === "upcoming" ? "No movies with confirmed release dates in the next three months were found. Check back later." : "Try another filter or check back later."}
                </p>
                {query && <button type="button" className="popular-state-action" onClick={() => navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`)}>
                  Search all FILMEE <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>}
              </div>
            )}
            {!activeLoading && !activeError && !query && visibleTitles.length > 0 && filter !== 'upcoming' && (
              <p className="popular-chart-footnote">Rankings refresh weekly.</p>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
