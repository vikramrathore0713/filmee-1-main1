import { NewsArticle } from "../types";

export type NewsRegion = 'hollywood' | 'bollywood';

export const HOLLYWOOD_CACHE_KEY = "filmee_news_cache_v5";
export const BOLLYWOOD_CACHE_KEY = "filmee_bollywood_news_cache_v2";
const CACHE_DURATION = 10 * 60 * 1000;

const REGION_SNAPSHOT_PATHS: Record<NewsRegion, string> = {
    hollywood: '/news_snapshot.json',
    bollywood: '/news_snapshot_bollywood.json',
};

export interface CachedNews {
    timestamp: number;
    data: NewsArticle[];
}

export interface NewsApiResponse {
    region: NewsRegion;
    generatedAt: string;
    stale: boolean;
    data: NewsArticle[];
}

interface NewsSnapshotEnvelope {
    generatedAt?: string;
    data?: NewsArticle[];
}

const calculateReadTime = (content: string): string | undefined => {
    const wordCount = content.trim().split(/\s+/).filter(Boolean).length;
    return wordCount < 80 ? undefined : `${Math.max(1, Math.ceil(wordCount / 220))} min read`;
};

const normalizeArticle = (article: NewsArticle): NewsArticle => {
    const originalDate = new Date(article.originalDate);
    const content = article.content || article.summary || '';
    return {
        ...article,
        originalDate: Number.isFinite(originalDate.getTime()) ? originalDate : new Date(0),
        readTime: article.readTime || calculateReadTime(content),
    };
};

const isArticleArray = (value: unknown): value is NewsArticle[] => Array.isArray(value);

export const getStoredNews = (key: string = HOLLYWOOD_CACHE_KEY): CachedNews | null => {
    try {
        const stored = localStorage.getItem(key);
        if (!stored) return null;
        const parsed = JSON.parse(stored) as CachedNews;
        if (!Number.isFinite(parsed?.timestamp) || !isArticleArray(parsed?.data)) return null;
        return { timestamp: parsed.timestamp, data: parsed.data.map(normalizeArticle) };
    } catch {
        return null;
    }
};

export const storeNews = (
    news: NewsArticle[],
    key: string = HOLLYWOOD_CACHE_KEY,
    timestamp = Date.now(),
) => {
    try {
        const cache: CachedNews = { timestamp, data: news };
        localStorage.setItem(key, JSON.stringify(cache));
    } catch {
        // News remains usable in-memory when storage is unavailable.
    }
};

export const clearCache = (key: string) => {
    try { localStorage.removeItem(key); } catch { /* no-op */ }
};

export const isCacheStale = (timestamp: number): boolean => (Date.now() - timestamp) > CACHE_DURATION;

export const sortNewsByFreshness = (articles: NewsArticle[]): NewsArticle[] => [...articles].sort((a, b) => (
    new Date(b.originalDate).getTime() - new Date(a.originalDate).getTime()
));

/** Load the packaged last-good snapshot for offline/server failure recovery. */
export const fetchNewsSnapshot = async (region: NewsRegion): Promise<CachedNews | null> => {
    try {
        const response = await fetch(REGION_SNAPSHOT_PATHS[region]);
        if (!response.ok) return null;
        const payload = await response.json() as NewsArticle[] | NewsSnapshotEnvelope;
        const rawData = Array.isArray(payload) ? payload : payload.data;
        if (!isArticleArray(rawData) || rawData.length === 0) return null;
        const data = rawData.map(normalizeArticle);
        const generatedAt = Array.isArray(payload) ? Number.NaN : Date.parse(payload.generatedAt || '');
        const newestArticle = data.reduce((newest, article) => (
            Math.max(newest, new Date(article.originalDate).getTime() || 0)
        ), 0);
        return {
            timestamp: Number.isFinite(generatedAt) ? generatedAt : newestArticle,
            data: sortNewsByFreshness(data),
        };
    } catch {
        return null;
    }
};

/** Fetch server-normalized news; the browser never parses or proxies RSS. */
export const fetchNews = async (region: NewsRegion): Promise<NewsApiResponse> => {
    const response = await fetch(`/api/news?region=${encodeURIComponent(region)}`, {
        headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`News request failed (${response.status})`);

    const payload = await response.json() as Partial<NewsApiResponse>;
    if (!isArticleArray(payload.data) || payload.data.length === 0) {
        throw new Error('News response did not contain articles');
    }

    return {
        region,
        generatedAt: typeof payload.generatedAt === 'string' ? payload.generatedAt : new Date().toISOString(),
        stale: payload.stale === true,
        data: sortNewsByFreshness(payload.data.map(normalizeArticle)),
    };
};
