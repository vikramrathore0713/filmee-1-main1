import { openTitle } from '../utils/titleNavigation';
import { useRouteVisibleRef } from '../components/RouteVisibility';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { navigatePrimaryTab } from '../utils/primaryNavigation';
import { motion, useReducedMotion } from "framer-motion";
import { AlertCircle, ArrowUpRight, CalendarDays, Clapperboard, Film, Flame, RefreshCw, Search, TrendingUp, X } from "lucide-react";
import { FilmPoster } from "../components/FilmPoster";
import { Logo } from "../components/Logo";
import { TitleLanguageMenu } from "../components/TitleLanguageMenu";
import { mockDb, TMDB_IMAGE_BASE } from "../mockDb";
import { useSessionViewState } from "../utils/useSessionViewState";
import { normalizeTitleLanguage, titleLanguageOptions } from "../utils/titleLanguages";
import {
  fetchPopularWeek,
  readPopularWeekCache,
  PopularMediaType,
  PopularWeekTitle,
} from "../services/popularWeekService";
import { fetchUpcomingPopularMovies, readUpcomingPopularCache } from "../services/upcomingPopularService";
import { fetchNewReleases, newReleasesWindow, readNewReleasesCache } from "../services/newReleasesService";

type PopularFilter = "all" | PopularMediaType | "upcoming" | "new";
type WeeklyFilter = Exclude<PopularFilter, "upcoming" | "new">;
type PopularSection = 'new' | 'trending' | 'upcoming';
type LanguageSelections = Record<PopularSection, string>;
const isLanguageSelections = (value: unknown): value is LanguageSelections => {
  if (!value || typeof value !== 'object') return false;
  return ['new', 'trending', 'upcoming'].every(section => {
    const code = (value as LanguageSelections)[section as PopularSection];
    return code === '' || (typeof code === 'string' && normalizeTitleLanguage(code) === code);
  });
};
const isPopularFilter = (value: unknown): value is PopularFilter => ['all', 'movie', 'tv', 'upcoming', 'new'].includes(value as string);
const isWeeklyFilter = (value: unknown): value is WeeklyFilter => ['all', 'movie', 'tv'].includes(value as string);
const isSearchQuery = (value: unknown): value is string => typeof value === 'string';
const isSearchOpen = (value: unknown): value is boolean => typeof value === 'boolean';
type UpcomingPage = { query: string; language: string; count: number };
const isUpcomingPage = (value: unknown): value is UpcomingPage => Boolean(value && typeof value === 'object' &&
  typeof (value as UpcomingPage).query === 'string' && typeof (value as UpcomingPage).language === 'string' &&
  Number.isSafeInteger((value as UpcomingPage).count) && (value as UpcomingPage).count >= 40);

const filters: Array<{ value: WeeklyFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Series" },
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

function PopularPoster({ item, onOpen, showReleaseDate, interestCount = 0 }: {
  item: PopularWeekTitle;
  onOpen: () => void;
  showReleaseDate?: boolean;
  interestCount?: number;
}) {
  const mediaLabel = item.mediaType === "tv" ? "Series" : "Movie";

  return (
    <article className="popular-title" data-rank={item.rank}>
      <motion.button
        type="button"
        onClick={onOpen}
        data-poster-pressable
        data-detail-path={`/${item.mediaType}/${item.id}`}
        className="popular-poster-button"
        transition={{ duration: 0.12 }}
        aria-label={`Open ${item.title}, ${mediaLabel.toLowerCase()} details`}
      >
        <span className="popular-artwork">
          <FilmPoster
            src={item.posterPath ? `${TMDB_IMAGE_BASE}${item.posterPath}` : undefined}
            title={item.title}
            decorative
            eager={item.rank <= 6}
            className="popular-poster"
            imageClassName="popular-poster-image"
            sizes="(min-width: 1200px) 195px, (min-width: 900px) 23vw, (min-width: 640px) 30vw, 46vw"
          />
        </span>

        <span className="popular-poster-copy">
          <span className="popular-film-heading">
            {!showReleaseDate && (
              <span className="popular-rank" data-leading={item.rank <= 3} aria-label={`Rank ${item.rank}`}>
                {String(item.rank).padStart(2, '0')}
              </span>
            )}
            <span className="popular-film-name">{item.title}</span>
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
            {showReleaseDate && interestCount > 0 && (
              <span className="popular-interest" aria-label={`${interestCount} interested`}>
                <Flame aria-hidden="true" />
                {interestCount.toLocaleString()} Interested
              </span>
            )}
          </span>
        </span>
      </motion.button>
    </article>
  );
}

export default function VideosPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const routeVisibleRef = useRouteVisibleRef();
  const viewKey = `popular:${mockDb.currentUser?.id ?? 'guest'}`;
  const [titles, setTitles] = useState<PopularWeekTitle[]>(() => readPopularWeekCache() ?? []);
  const [filter, setFilter] = useSessionViewState<PopularFilter>(`${viewKey}:filter`, "new", isPopularFilter);
  const [weeklyFilter, setWeeklyFilter] = useSessionViewState<WeeklyFilter>(`${viewKey}:weekly-filter`, "all", isWeeklyFilter);
  const [languages, setLanguages] = useSessionViewState<LanguageSelections>(`${viewKey}:languages`, { new: '', trending: '', upcoming: '' }, isLanguageSelections);
  const [loading, setLoading] = useState(() => !readPopularWeekCache());
  const [hasLoadedTrending, setHasLoadedTrending] = useState(() => readPopularWeekCache() !== undefined);
  const [error, setError] = useState<string | null>(null);
  const [upcomingTitles, setUpcomingTitles] = useState<PopularWeekTitle[] | null>(() => readUpcomingPopularCache() ?? null);
  const [hasLoadedUpcoming, setHasLoadedUpcoming] = useState(() => readUpcomingPopularCache() !== undefined);
  const [upcomingLoading, setUpcomingLoading] = useState(() => readUpcomingPopularCache() === undefined);
  const [upcomingError, setUpcomingError] = useState<string | null>(null);
  const [upcomingInterestCounts, setUpcomingInterestCounts] = useState<Record<string, number>>({});
  const [newTitles, setNewTitles] = useState<PopularWeekTitle[]>(() => readNewReleasesCache() ?? []);
  const [newLoading, setNewLoading] = useState(() => !readNewReleasesCache());
  const [newError, setNewError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useSessionViewState(`${viewKey}:search-query`, "", isSearchQuery);
  const [searchOpen, setSearchOpen] = useSessionViewState(`${viewKey}:search-open`, false, isSearchOpen);
  const [upcomingPage, setUpcomingPage] = useSessionViewState<UpcomingPage>(`${viewKey}:upcoming-page`, { query: '', language: '', count: 40 }, isUpcomingPage);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const chartHeadingRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus({ preventScroll: true });
  }, [searchOpen]);

  const loadTitles = useCallback(async (signal?: AbortSignal) => {
    setLoading(!readPopularWeekCache());
    setError(null);

    try {
      const nextTitles = await fetchPopularWeek(signal);
      if (!signal?.aborted) {
        setTitles(nextTitles);
        setHasLoadedTrending(true);
      }
    } catch (loadError) {
      if (signal?.aborted) return;
      console.error("Failed to load this week's popular titles", loadError);
      setError("Popular titles could not be loaded right now.");
      setHasLoadedTrending(true);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (filter === "new" || filter === "upcoming" || hasLoadedTrending) return;
    const controller = new AbortController();
    void loadTitles(controller.signal);
    return () => controller.abort();
  }, [filter, hasLoadedTrending, loadTitles]);

  const loadUpcomingTitles = useCallback(async (signal?: AbortSignal) => {
    setUpcomingLoading(true);
    setUpcomingError(null);
    try {
      const nextTitles = await fetchUpcomingPopularMovies(signal, titles => {
        if (!signal?.aborted) setUpcomingTitles(titles);
      });
      if (!signal?.aborted) {
        setUpcomingTitles(nextTitles);
        setHasLoadedUpcoming(true);
      }
    } catch (loadError) {
      if (signal?.aborted) return;
      console.error("Failed to load upcoming movies", loadError);
      setUpcomingTitles(previous => previous ?? []);
      setHasLoadedUpcoming(true);
      setUpcomingError("Upcoming movies could not be loaded right now.");
    } finally {
      if (!signal?.aborted) setUpcomingLoading(false);
    }
  }, []);

  useEffect(() => {
    if (filter !== "upcoming" || hasLoadedUpcoming) return;
    const controller = new AbortController();
    void loadUpcomingTitles(controller.signal);
    return () => controller.abort();
  }, [filter, hasLoadedUpcoming, loadUpcomingTitles]);

  const loadNewTitles = useCallback(async (signal?: AbortSignal) => {
    const cached = readNewReleasesCache();
    setNewLoading(!cached);
    if (cached !== undefined) setNewTitles(cached);
    setNewError(null);
    try {
      const nextTitles = await fetchNewReleases(signal);
      if (!signal?.aborted) setNewTitles(nextTitles);
    } catch (loadError) {
      if (signal?.aborted) return;
      console.error("Failed to load new releases", loadError);
      setNewError("New releases could not be loaded right now.");
    } finally {
      if (!signal?.aborted) setNewLoading(false);
    }
  }, []);

  useNetworkRevalidation(() => {
    const controller = new AbortController();
    void (filter === 'new' ? loadNewTitles(controller.signal)
      : filter === 'upcoming' ? loadUpcomingTitles(controller.signal) : loadTitles(controller.signal));
    return () => controller.abort();
  });

  useEffect(() => {
    if (filter !== "new") return;
    const controller = new AbortController();
    void loadNewTitles(controller.signal);
    let midnightTimer: ReturnType<typeof setTimeout>;
    const scheduleMidnightRefresh = () => {
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      midnightTimer = setTimeout(() => {
        void loadNewTitles(controller.signal);
        scheduleMidnightRefresh();
      }, midnight.getTime() - now.getTime() + 100);
    };
    const refreshOnReturn = () => {
      if (!readNewReleasesCache()) void loadNewTitles(controller.signal);
    };
    scheduleMidnightRefresh();
    window.addEventListener("focus", refreshOnReturn);
    return () => {
      controller.abort();
      clearTimeout(midnightTimer);
      window.removeEventListener("focus", refreshOnReturn);
    };
  }, [filter, loadNewTitles]);

  const { earliest, latest } = newReleasesWindow();
  const trendingMediaFilter = filter === 'new' || filter === 'upcoming' ? weeklyFilter : filter;
  const languageOptions = useMemo(() => ({
    new: titleLanguageOptions(newTitles.filter(item => item.releaseDate && item.releaseDate >= earliest && item.releaseDate <= latest)),
    trending: titleLanguageOptions(titles.filter(item => trendingMediaFilter === 'all' || item.mediaType === trendingMediaFilter)),
    upcoming: titleLanguageOptions(upcomingTitles ?? []),
  }), [titles, newTitles, upcomingTitles, trendingMediaFilter, earliest, latest]);

  useEffect(() => {
    const ready = { new: !newLoading, trending: hasLoadedTrending && !loading, upcoming: upcomingTitles !== null && !upcomingLoading };
    setLanguages(previous => {
      const invalid = (['new', 'trending', 'upcoming'] as const).filter(section =>
        ready[section] && previous[section] && !languageOptions[section].some(option => option.code === previous[section]),
      );
      if (invalid.length === 0) return previous;
      const next = { ...previous };
      invalid.forEach(section => { next[section] = ''; });
      return next;
    });
  }, [languageOptions, newLoading, loading, hasLoadedTrending, upcomingTitles, upcomingLoading, setLanguages]);

  const filteredTitles = useMemo(
    () => filter === "new" ? newTitles.filter((item) => item.releaseDate && item.releaseDate >= earliest && item.releaseDate <= latest)
      : filter === "upcoming" ? upcomingTitles ?? []
      : filter === "all" ? titles : titles.filter((item) => item.mediaType === filter),
    [filter, titles, upcomingTitles, newTitles, earliest, latest],
  );
  const query = searchQuery.trim().toLocaleLowerCase();
  const activeSection: PopularSection = filter === 'new' ? 'new' : filter === 'upcoming' ? 'upcoming' : 'trending';
  const selectedLanguage = languageOptions[activeSection].some(option => option.code === languages[activeSection])
    ? languages[activeSection] : '';
  const visibleTitles = useMemo(() => filteredTitles.filter((item) => (
    (!selectedLanguage || normalizeTitleLanguage(item.originalLanguage) === selectedLanguage) &&
    (!query || item.title.toLocaleLowerCase().includes(query))
  )), [filteredTitles, query, selectedLanguage]);
  const activeLoading = filter === "new" ? newLoading : filter === "upcoming" ? upcomingLoading : loading;
  const activeError = filter === "new" ? newError : filter === "upcoming" ? upcomingError : error;
  const upcomingVisibleCount = upcomingPage.query === query && upcomingPage.language === selectedLanguage ? upcomingPage.count : 40;
  const displayedTitles = filter === 'upcoming' ? visibleTitles.slice(0, upcomingVisibleCount) : visibleTitles;
  const interestMovieIds = filter === 'upcoming' ? displayedTitles.map(item => String(item.id)).join(',') : '';
  useEffect(() => {
    // Read user interest counts for cards being displayed, not thousands of hidden titles.
    if (upcomingLoading || !interestMovieIds || typeof mockDb.getMovieInterestCounts !== 'function') return;
    let active = true;
    void mockDb.getMovieInterestCounts(interestMovieIds.split(','))
      .then(counts => { if (active) setUpcomingInterestCounts(counts); })
      .catch(() => { if (active) setUpcomingInterestCounts({}); });
    return () => { active = false; };
  }, [interestMovieIds, upcomingLoading]);

  const performSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (searchQuery.trim()) navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  const returnToChartStart = (animate = true) => {
    const heading = chartHeadingRef.current;
    const controls = controlsRef.current;
    if (!heading || !controls) return;
    const safeTop = parseFloat(getComputedStyle(controls).top) || 0;
    if (!routeVisibleRef.current) return;
    const chartTop = heading.getBoundingClientRect().top + window.scrollY - controls.offsetHeight - safeTop;
    if (window.scrollY > chartTop) {
      window.scrollTo({ top: Math.max(0, chartTop), behavior: reduceMotion || !animate ? 'instant' : 'smooth' });
    }
  };

  const selectFilter = (nextFilter: PopularFilter, animate = true) => {
    setFilter(nextFilter);
    if (nextFilter !== "upcoming" && nextFilter !== "new") setWeeklyFilter(nextFilter);
    returnToChartStart(animate);
  };

  const toggleSearch = () => {
    if (searchOpen) {
      setSearchQuery('');
      searchTriggerRef.current?.focus({ preventScroll: true });
    }
    setSearchOpen(!searchOpen);
  };

  return (
    <div className="filmee-popular">
      <header className="popular-brand-bar">
        <button type="button" className="popular-brand" aria-label="Go to Filmee home" onClick={() => navigatePrimaryTab(navigate, location.pathname, '/home')}>
          <Logo size="h-6" compact />
          <span>FILMEE</span>
        </button>
        <div className="popular-header-actions">
          <h1 id="popular-week-title">{filter === 'upcoming' ? 'Coming soon' : 'Popular'}</h1>
          <motion.button
            ref={searchTriggerRef}
            type="button"
            className="popular-search-trigger"
            aria-label={searchOpen ? 'Close popular search' : 'Search popular titles'}
            aria-expanded={searchOpen}
            aria-controls={searchOpen ? "popular-search" : undefined}
            onClick={toggleSearch}
            whileTap={reduceMotion ? undefined : { scale: 0.96 }}
          >
            {searchOpen ? <X aria-hidden="true" strokeWidth={1.7} /> : <Search aria-hidden="true" strokeWidth={1.7} />}
          </motion.button>
        </div>
      </header>

      <main className="popular-layout">
        <section aria-labelledby="popular-week-title" aria-busy={activeLoading}>
          <div ref={controlsRef} className="popular-controls">
            {searchOpen && <form id="popular-search" onSubmit={performSearch} role="search" className="popular-search">
              <Search className="popular-search-icon" strokeWidth={1.7} aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                aria-label="Search popular titles"
                placeholder="Find a film or series"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  returnToChartStart(false);
                }}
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
            </form>}
            <div role="group" aria-label="Filter popular titles">
              <div className="popular-modes" role="group" aria-label="Browse popular">
                {[
                  { section: 'new' as const, value: 'new' as const, label: 'New releases', Icon: Clapperboard, selected: filter === 'new' },
                  { section: 'trending' as const, value: trendingMediaFilter, label: 'Trending', Icon: TrendingUp, selected: filter !== 'upcoming' && filter !== 'new' },
                  { section: 'upcoming' as const, value: 'upcoming' as const, label: 'Upcoming', Icon: CalendarDays, selected: filter === 'upcoming' },
                ].map(({ section, value, label, Icon, selected }) => (
                  <div key={label} className="popular-mode-group">
                    <motion.button
                      type="button"
                      className="popular-mode"
                      aria-pressed={selected}
                      onClick={() => selectFilter(value)}
                      whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                    >
                      <Icon aria-hidden="true" strokeWidth={1.7} />
                      {label}
                    </motion.button>
                    <TitleLanguageMenu
                      label={label}
                      options={languageOptions[section]}
                      value={languages[section]}
                      loading={section === 'new' ? newLoading : section === 'upcoming' ? upcomingLoading : loading}
                      onOpen={() => selectFilter(value, false)}
                      onChange={language => {
                        setLanguages(previous => ({ ...previous, [section]: language }));
                        returnToChartStart();
                      }}
                    />
                    {selected && <span className="popular-mode-marker" aria-hidden="true" />}
                  </div>
                ))}
              </div>
              {filter !== 'upcoming' && filter !== 'new' && <div className="popular-filters" role="group" aria-label="Media type">
                {filters.map((option) => (
                  <motion.button
                    type="button"
                    key={option.value}
                    className="popular-filter"
                    aria-pressed={filter === option.value}
                    onClick={() => selectFilter(option.value)}
                    whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                  >
                    <span>{option.label}</span>
                  </motion.button>
                ))}
              </div>}
            </div>
          </div>

          <div ref={chartHeadingRef} className="popular-chart-heading">
            <span>{filter === 'new' ? 'Last 2 weeks' : filter === 'upcoming' ? 'Next 6 months' : 'This week'}</span>
            <span className="popular-result-count" aria-live="polite" aria-atomic="true">
              {activeLoading ? filteredTitles.length ? 'Refreshing titles…' : 'Loading titles…' : `${visibleTitles.length} ${visibleTitles.length === 1 ? 'title' : 'titles'}`}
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
                  onClick={() => void (filter === "new" ? loadNewTitles() : filter === "upcoming" ? loadUpcomingTitles() : loadTitles())}
                  className="popular-state-action"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
                </button>
              </div>
            )}

            {(!activeError || filteredTitles.length > 0) && (
              <div className="popular-grid">
                {activeLoading && filteredTitles.length === 0
                  ? Array.from({ length: 12 }, (_, index) => <PosterSkeleton key={index} />)
                  : displayedTitles.map((item) => (
                      <PopularPoster
                        key={`${item.mediaType}-${item.id}`}
                        item={item}
                        showReleaseDate={filter === "upcoming" || filter === "new"}
                        interestCount={filter === "upcoming" ? upcomingInterestCounts[String(item.id)] || 0 : 0}
                        onOpen={() => openTitle(navigate, { id: String(item.id), title: item.title, poster: item.posterPath ? `${TMDB_IMAGE_BASE}${item.posterPath}` : undefined, year: /^\d+$/.test(item.year) ? Number(item.year) : undefined, media_type: item.mediaType, release_date: item.releaseDate, rating: item.score == null ? undefined : item.score / 10 })}
                      />
                    ))}
              </div>
            )}

            {filter === 'upcoming' && !activeLoading && !activeError && displayedTitles.length < visibleTitles.length && (
              <div className="mt-6 flex justify-center">
                <button type="button" className="popular-state-action" aria-label="Show more upcoming movies"
                  onClick={() => setUpcomingPage({ query, language: selectedLanguage, count: upcomingVisibleCount + 40 })}>
                  Show more
                </button>
              </div>
            )}

            {!activeLoading && !activeError && visibleTitles.length === 0 && (
              <div className="popular-state">
                {query ? <Search className="h-6 w-6" aria-hidden="true" /> : <Film className="h-6 w-6" aria-hidden="true" />}
                <h2 className="popular-state-title">{query ? 'No matches in this chart' : filter === "new" ? "No new releases to show" : filter === "upcoming" ? "No upcoming movies to show" : "Nothing popular to show"}</h2>
                <p>
                  {query ? 'Try another title or explore all of FILMEE.' : filter === "new" ? "No Indian or Hollywood movies with confirmed releases in the last two weeks were found. Check back later." : filter === "upcoming" ? "No movies with confirmed release dates in the next six months were found. Check back later." : "Try another filter or check back later."}
                </p>
                {query && <button type="button" className="popular-state-action" onClick={() => navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`)}>
                  Search all FILMEE <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>}
              </div>
            )}
            {!activeLoading && !activeError && !query && visibleTitles.length > 0 && filter !== 'upcoming' && (
              <p className="popular-chart-footnote">{filter === 'new' ? 'Indian cinema and Hollywood · Newest releases first.' : 'Rankings refresh weekly.'}</p>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
