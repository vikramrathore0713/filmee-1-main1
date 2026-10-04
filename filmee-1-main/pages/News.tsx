import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import { AlertCircle, Clapperboard, ExternalLink, Film, RefreshCw } from "lucide-react";
import { GlassHeader } from "../components/GlassHeader";
import {
  BOLLYWOOD_CACHE_KEY,
  fetchNews,
  fetchNewsSnapshot,
  getStoredNews,
  HOLLYWOOD_CACHE_KEY,
  isCacheStale,
  NewsRegion,
  storeNews,
} from "../services/newsService";
import { detectUserRegion } from "../services/locationService";
import { NewsArticle } from "../types";
import { NewsDetailsModal } from "../components/NewsDetailsModal";
import { mockDb } from "../mockDb";
import { useSessionViewState } from "../utils/useSessionViewState";

const ARTICLES_PER_PAGE = 15;

interface RegionFeedState {
  articles: NewsArticle[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  updatedAt: number | null;
}

const createInitialFeed = (): RegionFeedState => ({
  articles: [],
  loading: true,
  refreshing: false,
  error: null,
  updatedAt: null,
});

const REGION_CONFIG: Record<NewsRegion, { cacheKey: string }> = {
  hollywood: { cacheKey: HOLLYWOOD_CACHE_KEY },
  bollywood: { cacheKey: BOLLYWOOD_CACHE_KEY },
};

function NewsImage({ src, className, priority = false }: { src?: string; className: string; priority?: boolean }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [src]);

  if (!src || failed) {
    return (
      <span className={`flex items-center justify-center bg-muted text-muted-foreground ${className}`} aria-hidden="true">
        <Film className="h-8 w-8" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      className={className}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

function FeaturedStory({ article, onOpen, observe }: { article: NewsArticle; onOpen: () => void; observe?: (node: HTMLDivElement | null) => void }) {
  return (
    <div ref={observe}>
      <article className="overflow-hidden rounded-2xl border border-border bg-card transition-colors duration-150 hover:border-cinema-cyan/25">
        <button
          type="button"
          onClick={onOpen}
          className="grid w-full text-left transition-transform ease-out [transition-duration:120ms] active:scale-[0.997] md:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.9fr)]"
          aria-label={`Read ${article.title}`}
        >
          <span className="block aspect-[16/10] overflow-hidden bg-muted md:aspect-auto md:min-h-[22rem]">
            <NewsImage src={article.imageUrl} className="h-full w-full object-cover object-top" priority />
          </span>
          <span className="flex min-w-0 flex-col p-5 sm:p-7">
            <span className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.16em] text-primary">Featured story</span>
            <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <span className="truncate">{article.sourceName}</span>
              <span aria-hidden="true">•</span>
              <span className="shrink-0">{article.publishedAt}</span>
            </span>
            <span className="mt-3 line-clamp-3 text-2xl font-extrabold leading-tight text-foreground sm:text-3xl">{article.title}</span>
            {article.summary && <span className="mt-3 line-clamp-3 text-sm leading-6 text-muted-foreground">{article.summary}</span>}
            {article.readTime && <span className="mt-auto pt-5 text-xs font-semibold text-muted-foreground">{article.readTime}</span>}
          </span>
        </button>
        <div className="flex min-h-11 items-center justify-end border-t border-border px-5 sm:px-7">
          <a
            href={article.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center gap-1.5 text-xs font-bold text-foreground transition-colors hover:text-primary"
            aria-label={`Open ${article.title} at ${article.sourceName}`}
          >
            Read at {article.sourceName} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </article>
    </div>
  );
}

function StoryCard({ article, onOpen, observe }: { article: NewsArticle; onOpen: () => void; observe?: (node: HTMLDivElement | null) => void }) {
  return (
    <div ref={observe}>
      <article className="h-full overflow-hidden rounded-xl border border-border bg-card transition-colors duration-150 hover:border-cinema-cyan/25">
        <button
          type="button"
          onClick={onOpen}
          className="flex w-full gap-4 p-3 text-left transition-transform ease-out [transition-duration:120ms] active:scale-[0.995] md:block md:p-0"
          aria-label={`Read ${article.title}`}
        >
          <span className="block aspect-[4/3] w-28 shrink-0 overflow-hidden rounded-lg bg-muted sm:w-36 md:aspect-video md:w-full md:rounded-none">
            <NewsImage src={article.imageUrl} className="h-full w-full object-cover object-top" />
          </span>
          <span className="block min-w-0 flex-1 py-0.5 md:p-5">
            <span className="flex items-center gap-2 text-[11px] font-semibold text-muted-foreground md:text-xs">
              <span className="truncate">{article.sourceName}</span>
              <span aria-hidden="true">•</span>
              <span className="shrink-0">{article.publishedAt}</span>
            </span>
            <span className="mt-1.5 line-clamp-3 text-[15px] font-bold leading-5 text-foreground md:line-clamp-2 md:text-lg md:leading-6">{article.title}</span>
            {article.summary && <span className="mt-2 hidden line-clamp-2 text-sm leading-6 text-muted-foreground md:block">{article.summary}</span>}
            {article.readTime && <span className="mt-2 hidden text-xs font-semibold text-muted-foreground md:block">{article.readTime}</span>}
          </span>
        </button>
        <div className="hidden min-h-11 items-center justify-end border-t border-border px-5 md:flex">
          <a
            href={article.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center gap-1.5 text-xs font-bold text-foreground transition-colors hover:text-primary"
            aria-label={`Open ${article.title} at ${article.sourceName}`}
          >
            Source <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </article>
    </div>
  );
}

export default function NewsPage() {
  const [regionFeeds, setRegionFeeds] = useState<Record<NewsRegion, RegionFeedState>>({
    hollywood: createInitialFeed(),
    bollywood: createInitialFeed(),
  });
  const viewScope = `news:${mockDb.currentUser?.id ?? 'guest'}`;
  const [preferredRegion, setActiveTab] = useSessionViewState<NewsRegion | null>(`${viewScope}:region`, null,
    (value): value is NewsRegion | null => value === null || value === 'hollywood' || value === 'bollywood');
  const activeTab = preferredRegion ?? 'hollywood';
  const [pages, setPages] = useSessionViewState<Record<NewsRegion, number>>(`${viewScope}:pages`, { hollywood: 1, bollywood: 1 },
    (value): value is Record<NewsRegion, number> => Boolean(value && typeof value === 'object'
      && ['hollywood', 'bollywood'].every(region => {
        const count = (value as Record<string, unknown>)[region];
        return typeof count === 'number' && Number.isInteger(count) && count > 0;
      })));
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(null);
  const observer = useRef<IntersectionObserver | null>(null);
  const activeTabRef = useRef<NewsRegion>('hollywood');
  const requestVersion = useRef<Record<NewsRegion, number>>({ hollywood: 0, bollywood: 0 });

  const updateRegion = useCallback((region: NewsRegion, update: (state: RegionFeedState) => RegionFeedState) => {
    setRegionFeeds((current) => ({ ...current, [region]: update(current[region]) }));
  }, []);

  const loadRegion = useCallback(async (region: NewsRegion, force = false) => {
    const requestId = ++requestVersion.current[region];
    const { cacheKey } = REGION_CONFIG[region];

    updateRegion(region, (state) => ({
      ...state,
      loading: state.articles.length === 0,
      refreshing: force || state.articles.length > 0,
      error: null,
    }));

    if (!force) {
      const cached = getStoredNews(cacheKey);
      if (cached?.data.length) {
        updateRegion(region, (state) => ({
          ...state,
          articles: cached.data,
          loading: false,
          updatedAt: cached.timestamp,
        }));

        if (!isCacheStale(cached.timestamp)) {
          updateRegion(region, (state) => ({ ...state, refreshing: false }));
          return;
        }
      } else {
        const snapshot = await fetchNewsSnapshot(region);
        if (requestId !== requestVersion.current[region]) return;
        if (snapshot?.data.length) {
          updateRegion(region, (state) => ({
            ...state,
            articles: snapshot.data,
            loading: false,
            updatedAt: snapshot.timestamp,
          }));
        }
      }
    }

    try {
      const response = await fetchNews(region);
      if (requestId !== requestVersion.current[region]) return;

      if (response.data.length > 0) {
        const generatedAt = Date.parse(response.generatedAt);
        storeNews(response.data, cacheKey);
        updateRegion(region, (state) => ({
          ...state,
          articles: response.data,
          error: response.stale
            ? 'Live sources are unavailable. Showing the most recent saved edition.'
            : null,
          updatedAt: Number.isFinite(generatedAt) ? generatedAt : Date.now(),
        }));
        if (force) setPages((current) => ({ ...current, [region]: 1 }));
      }
    } catch {
      if (requestId === requestVersion.current[region]) {
        updateRegion(region, (state) => ({
          ...state,
          error: state.articles.length > 0
            ? 'Could not update this edition. Showing the most recent saved stories.'
            : 'Cinema news is unavailable right now. Please try again.',
        }));
      }
    } finally {
      if (requestId === requestVersion.current[region]) {
        updateRegion(region, (state) => ({ ...state, loading: false, refreshing: false }));
      }
    }
  }, [updateRegion]);

  useNetworkRevalidation(() => { void loadRegion(activeTabRef.current); });

  useEffect(() => {
    activeTabRef.current = activeTab;
    loadRegion(activeTab);
  }, [activeTab, loadRegion]);

  useEffect(() => {
    let cancelled = false;
    if (preferredRegion === null) detectUserRegion().then((region) => {
      if (!cancelled) setActiveTab(current => current ?? region);
    });

    const intervalId = window.setInterval(() => {
      loadRegion(activeTabRef.current, true);
    }, 60 * 60 * 1000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [loadRegion]);

  const activeFeed = regionFeeds[activeTab];
  const displayedArticles = activeFeed.articles.slice(0, pages[activeTab] * ARTICLES_PER_PAGE);
  const hasMore = displayedArticles.length < activeFeed.articles.length;

  const lastArticleRef = useCallback((node: HTMLDivElement | null) => {
    if (activeFeed.loading || activeFeed.refreshing) return;
    observer.current?.disconnect();
    observer.current = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && hasMore) {
        setPages((current) => ({ ...current, [activeTab]: current[activeTab] + 1 }));
      }
    }, { rootMargin: '240px' });
    if (node) observer.current.observe(node);
  }, [activeFeed.loading, activeFeed.refreshing, activeTab, hasMore]);

  useEffect(() => () => observer.current?.disconnect(), []);

  const featuredArticle = displayedArticles[0];
  const remainingArticles = displayedArticles.slice(1);

  return (
    <div className="min-h-[100dvh] bg-background pb-32 text-foreground">
      <GlassHeader
        actionButton={
          <button
            type="button"
            onClick={() => loadRegion(activeTab, true)}
            disabled={activeFeed.loading || activeFeed.refreshing}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-[transform,background-color,color] ease-out [transition-duration:120ms] hover:bg-muted hover:text-foreground active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
            aria-label={activeFeed.refreshing ? 'Refreshing cinema news' : 'Refresh cinema news'}
            title="Refresh cinema news"
          >
            <RefreshCw className={`h-5 w-5 ${activeFeed.loading || activeFeed.refreshing ? 'animate-spin' : ''}`} />
          </button>
        }
      />

      <main className="mx-auto max-w-6xl px-5 pb-10 pt-4 sm:px-8 sm:pt-6">
        <h1 className="sr-only">News</h1>

        <div className="mb-6">
          <div className="relative grid w-full max-w-md grid-cols-2 gap-1 rounded-2xl border border-border bg-muted/60 p-1.5" role="tablist" aria-label="Choose cinema news region">
            <button
              id="international-news-tab"
              type="button"
              role="tab"
              aria-selected={activeTab === 'hollywood'}
              aria-controls="news-feed"
              onClick={() => setActiveTab('hollywood')}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-bold transition-[transform,background-color,color,border-color] ease-out [transition-duration:120ms] active:scale-[0.985] sm:text-sm ${activeTab === 'hollywood' ? 'border-primary/25 bg-primary/[0.06] text-primary' : 'border-transparent text-muted-foreground hover:bg-background hover:text-foreground'}`}
            >
              <Film className="h-4 w-4" /> International
            </button>
            <button
              id="indian-news-tab"
              type="button"
              role="tab"
              aria-selected={activeTab === 'bollywood'}
              aria-controls="news-feed"
              onClick={() => setActiveTab('bollywood')}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-bold transition-[transform,background-color,color,border-color] ease-out [transition-duration:120ms] active:scale-[0.985] sm:text-sm ${activeTab === 'bollywood' ? 'border-primary/25 bg-primary/[0.06] text-primary' : 'border-transparent text-muted-foreground hover:bg-background hover:text-foreground'}`}
            >
              <Clapperboard className="h-4 w-4" /> Indian cinema
            </button>
          </div>
        </div>

        <section
          id="news-feed"
          role="tabpanel"
          aria-labelledby={activeTab === 'hollywood' ? 'international-news-tab' : 'indian-news-tab'}
          aria-busy={activeFeed.loading || activeFeed.refreshing}
        >
          {activeFeed.error && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-4 py-3 text-sm text-foreground" role="status">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span className="min-w-0 flex-1 leading-5">{activeFeed.error}</span>
              <button type="button" onClick={() => loadRegion(activeTab, true)} className="min-h-11 shrink-0 rounded-lg px-3 text-xs font-bold text-primary hover:bg-primary/10">Retry</button>
            </div>
          )}

          {activeFeed.loading && displayedArticles.length === 0 ? (
            <div className="space-y-5">
              <div className="overflow-hidden rounded-2xl border border-border bg-card md:grid md:grid-cols-2">
                <div className="aspect-[16/10] animate-pulse bg-muted md:min-h-[22rem]" />
                <div className="space-y-3 p-6"><div className="h-3 w-1/3 animate-pulse rounded-full bg-muted" /><div className="h-7 w-4/5 animate-pulse rounded-full bg-muted" /><div className="h-4 w-full animate-pulse rounded-full bg-muted" /></div>
              </div>
              <div className="grid gap-3 md:grid-cols-2 md:gap-5">
                {[1, 2, 3, 4].map((item) => <div key={item} className="h-32 animate-pulse rounded-xl border border-border bg-muted md:h-80" />)}
              </div>
            </div>
          ) : featuredArticle ? (
            <>
              <FeaturedStory
                article={featuredArticle}
                onOpen={() => setSelectedArticle(featuredArticle)}
                observe={displayedArticles.length === 1 ? lastArticleRef : undefined}
              />
              {remainingArticles.length > 0 && (
                <div className="mt-5 grid items-stretch gap-3 md:grid-cols-2 md:gap-5">
                  {remainingArticles.map((article, index) => (
                    <div key={article.id}>
                      <StoryCard
                        article={article}
                        onOpen={() => setSelectedArticle(article)}
                        observe={index === remainingArticles.length - 1 ? lastArticleRef : undefined}
                      />
                    </div>
                  ))}
                </div>
              )}
              {!hasMore && (
                <div className="mx-auto mt-10 max-w-md rounded-full border border-border bg-muted/50 px-4 py-2 text-center text-xs font-semibold text-muted-foreground">You’re all caught up with this edition.</div>
              )}
            </>
          ) : (
            <div className="mx-auto flex min-h-72 max-w-2xl items-center justify-center rounded-xl border border-border bg-card p-8 text-center">
              <div>
                <span className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-muted text-muted-foreground"><Clapperboard className="h-7 w-7" /></span>
                <h2 className="text-2xl font-bold">No headlines in this edition</h2>
                <p className="mt-2 text-sm text-muted-foreground">Refresh the feed to check for the latest stories.</p>
                <button type="button" onClick={() => loadRegion(activeTab, true)} className="mt-5 min-h-11 rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground transition-transform active:scale-[0.98]">Try again</button>
              </div>
            </div>
          )}
        </section>
      </main>

      <NewsDetailsModal article={selectedArticle} isOpen={Boolean(selectedArticle)} onClose={() => setSelectedArticle(null)} />
    </div>
  );
}
