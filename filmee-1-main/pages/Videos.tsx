import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Film, RefreshCw } from "lucide-react";
import { GlassHeader } from "../components/GlassHeader";
import { TMDB_IMAGE_BASE } from "../mockDb";
import {
  fetchPopularWeek,
  PopularMediaType,
  PopularWeekTitle,
} from "../services/popularWeekService";

type PopularFilter = "all" | PopularMediaType;

const filters: Array<{ value: PopularFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Series" },
];

function PosterSkeleton() {
  return (
    <div aria-hidden="true" className="min-w-0 animate-pulse">
      <div className="aspect-[2/3] rounded-xl border border-border/60 bg-muted" />
      <div className="mt-2.5 h-3.5 w-4/5 rounded-full bg-muted" />
      <div className="mt-2 h-3 w-3/5 rounded-full bg-muted/70" />
    </div>
  );
}

function PopularPoster({ item, onOpen }: { item: PopularWeekTitle; onOpen: () => void }) {
  const mediaLabel = item.mediaType === "tv" ? "Series" : "Movie";

  return (
    <article className="min-w-0">
      <button
        type="button"
        onClick={onOpen}
        className="group block w-full min-w-0 text-left focus-visible:outline-none"
        aria-label={`Open ${item.title}, ${mediaLabel.toLowerCase()} details`}
      >
        <span className="relative block aspect-[2/3] overflow-hidden rounded-xl border border-border/70 bg-muted shadow-[0_8px_24px_rgba(0,0,0,0.08)] transition-[transform,border-color,box-shadow] duration-200 group-hover:-translate-y-0.5 group-hover:border-foreground/20 group-hover:shadow-[0_12px_30px_rgba(0,0,0,0.14)] group-active:translate-y-0 group-active:scale-[0.985] group-focus-visible:ring-2 group-focus-visible:ring-primary group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background motion-reduce:transition-none">
          <img
            src={`${TMDB_IMAGE_BASE}${item.posterPath}`}
            alt={`${item.title} poster`}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.015] motion-reduce:transition-none"
            loading="lazy"
          />
          <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white/90 backdrop-blur-sm" aria-label={`Rank ${item.rank}`}>
            {item.rank}
          </span>
        </span>

        <span className="mt-2.5 block min-w-0">
          <span className="block truncate text-[13px] font-bold leading-5 text-foreground sm:text-sm">
            {item.title}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center justify-between gap-2 text-[11px] font-medium leading-4 text-muted-foreground sm:text-xs">
            <span className="min-w-0 truncate">{item.year} · {mediaLabel}</span>
            {item.score !== null && (
              <span className="shrink-0 font-bold tabular-nums text-foreground/75">{item.score}%</span>
            )}
          </span>
        </span>
      </button>
    </article>
  );
}

export default function VideosPage() {
  const navigate = useNavigate();
  const [titles, setTitles] = useState<PopularWeekTitle[]>([]);
  const [filter, setFilter] = useState<PopularFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);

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

  const visibleTitles = useMemo(
    () => filter === "all" ? titles : titles.filter((item) => item.mediaType === filter),
    [filter, titles],
  );

  const performSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (searchQuery.trim()) navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  return (
    <div className="min-h-[100dvh] bg-background pb-[calc(7rem+env(safe-area-inset-bottom))] text-foreground lg:pb-12">
      <GlassHeader
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        performSearch={performSearch}
        searchResults={searchResults}
        setSearchResults={setSearchResults}
      />

      <main>
        <section aria-labelledby="popular-week-title" aria-busy={loading}>
          <h1 id="popular-week-title" className="sr-only">Popular movies and series this week</h1>

          <div className="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-40 border-b border-border/60 bg-background/95 backdrop-blur-xl lg:top-[calc(env(safe-area-inset-top)+4rem)]">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-8">
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">This week</span>
              <div className="grid grid-cols-3 rounded-lg bg-muted/70 p-0.5" role="group" aria-label="Filter popular titles">
                {filters.map((option) => {
                  const selected = filter === option.value;
                  return (
                    <button
                      type="button"
                      key={option.value}
                      onClick={() => setFilter(option.value)}
                      aria-pressed={selected}
                      className={`min-h-9 rounded-[0.4rem] px-3 text-xs font-bold transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] sm:px-4 ${selected ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mx-auto max-w-6xl px-4 pb-8 pt-4 sm:px-8 sm:pt-6">
            {error && !loading && (
              <div className="mx-auto flex min-h-64 max-w-md flex-col items-center justify-center px-6 text-center" role="alert">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-amber-500/10 text-amber-500">
                  <AlertCircle className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-4 text-sm font-semibold text-foreground">{error}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">Check your connection and try again.</p>
                <button
                  type="button"
                  onClick={() => void loadTitles()}
                  className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition-transform active:scale-[0.97]"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
                </button>
              </div>
            )}

            {!error && (
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 sm:gap-x-5 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6" aria-live="polite">
                {loading
                  ? Array.from({ length: 12 }, (_, index) => <PosterSkeleton key={index} />)
                  : visibleTitles.map((item) => (
                      <PopularPoster
                        key={`${item.mediaType}-${item.id}`}
                        item={item}
                        onOpen={() => navigate(`/${item.mediaType}/${item.id}`)}
                      />
                    ))}
              </div>
            )}

            {!loading && !error && visibleTitles.length === 0 && (
              <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-muted text-muted-foreground">
                  <Film className="h-6 w-6" aria-hidden="true" />
                </span>
                <h2 className="mt-4 text-base font-bold">Nothing popular to show</h2>
                <p className="mt-1 max-w-xs text-sm leading-5 text-muted-foreground">Try another filter or check back later.</p>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
