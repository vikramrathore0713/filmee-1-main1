import Parser from 'rss-parser';
import { NewsArticle } from "../types";

export type NewsRegion = 'hollywood' | 'bollywood';

// Initialize RSS Parser
const parser = new Parser({
    customFields: {
        item: [
            ['media:content', 'mediaContent'],
            ['media:thumbnail', 'mediaThumbnail'],
            ['content:encoded', 'contentEncoded'],
            ['dc:creator', 'creator'],
        ],
    },
});

// CORS proxy used by the browser-only RSS reader.
const CORS_PROXY = "https://corsproxy.io/?";

export const RSS_FEEDS = [
    { name: "Screen Rant", url: "https://screenrant.com/feed/" },
    { name: "Collider", url: "https://collider.com/feed/" },
    { name: "Variety", url: "https://variety.com/feed/" },
    { name: "Deadline", url: "https://deadline.com/feed/" },
    { name: "MovieWeb", url: "https://movieweb.com/feed/" },
    { name: "LRM Online", url: "https://lrmonline.com/feed/" },
    { name: "Consequence", url: "https://consequence.net/feed/" },
    { name: "E! Online", url: "https://www.eonline.com/syndication/rssfeeds/topstories.xml" }
];

export const BOLLYWOOD_FEEDS = [
    { name: "Pinkvilla", url: "https://www.pinkvilla.com/rss.xml" },
    { name: "Bollywood Hungama", url: "https://www.bollywoodhungama.com/rss/news.xml" },
    { name: "Koimoi", url: "https://www.koimoi.com/category/bollywood-news/feed/" },
    { name: "Filmfare", url: "https://www.filmfare.com/feeds/feeds.xml" },
    { name: "Hollywood Reporter India", url: "https://hollywoodreporterindia.com/" }
];

// Cache Configuration - VERSION 4 to force update with aggressive cleaning
export const HOLLYWOOD_CACHE_KEY = "filmee_news_cache_v4";
export const BOLLYWOOD_CACHE_KEY = "filmee_bollywood_news_cache_v1";
const CACHE_DURATION = 10 * 60 * 1000; // 10 minutes in milliseconds

const REGION_SNAPSHOT_PATHS: Record<NewsRegion, string> = {
    hollywood: '/news_snapshot.json',
    bollywood: '/news_snapshot_bollywood.json',
};

export interface CachedNews {
    timestamp: number;
    data: NewsArticle[];
}

interface NewsSnapshotEnvelope {
    generatedAt?: string;
    data?: NewsArticle[];
}

// Helper to strip HTML tags and clean text
const stripHtml = (html: string): string => {
    if (!html) return "";
    let text = html.replace(/<[^>]*>/g, "");
    const txt = document.createElement("textarea");
    txt.innerHTML = text;
    return txt.value.replace(/\s+/g, " ").trim();
};

const cleanSummary = (htmlContent: string): string => {
    let text = stripHtml(htmlContent);
    if (!text) return "";

    // Remove starting ellipses or junk
    text = text.replace(/^\.{2,}\s*/, "");

    const maxLength = 200; // Shorter for card summary
    let truncated = text;

    if (truncated.length > maxLength) {
        truncated = truncated.substring(0, maxLength);
    }

    const endings = ['. ', '! ', '? '];
    let maxIndex = -1;

    for (const end of endings) {
        const idx = truncated.lastIndexOf(end);
        if (idx > maxIndex) {
            maxIndex = idx;
        }
    }

    if (maxIndex > 20) {
        return truncated.substring(0, maxIndex + 1);
    }

    truncated = truncated.replace(/(\.{2,}|…)$/, "");
    truncated = truncated.replace(/[,;\s]+$/, "");

    if (!/[.!?]$/.test(truncated)) {
        truncated += ".";
    }

    return truncated;
};

// Helper for the full content (longer, less truncated)
const cleanContent = (htmlContent: string): string => {
    let text = stripHtml(htmlContent);

    // Aggressive cleanup of common RSS footer junk
    text = text.replace(/Read More.*$/i, "");
    text = text.replace(/Continue reading.*$/i, "");
    text = text.replace(/Click here for more.*$/i, "");
    text = text.replace(/The post.*appeared first on.*$/i, ""); // Common WP footer

    // Remove specific truncation markers
    text = text.replace(/\[\…\]/g, "");
    text = text.replace(/\[\.\.\.\]/g, "");
    text = text.replace(/\s+\.{3,}$/, ""); // Remove trailing dots

    // Clean up whitespace again after removals
    text = text.trim();

    // If text ends abruptly (no punctuation), try to cut at last sentence
    // But only if it's reasonably long (don't cut a short 1-sentence summary)
    if (text.length > 50 && !/[.!?]$/.test(text)) {
        const endings = ['.', '!', '?'];
        let lastEndIndex = -1;

        for (const end of endings) {
            const idx = text.lastIndexOf(end);
            if (idx > lastEndIndex) {
                lastEndIndex = idx;
            }
        }

        if (lastEndIndex !== -1 && (text.length - lastEndIndex) < 50) {
            text = text.substring(0, lastEndIndex + 1);
        } else {
            text += ".";
        }
    }

    return text;
}

const calculateReadTime = (content: string): string | undefined => {
    const wordCount = content.trim().split(/\s+/).filter(Boolean).length;
    if (wordCount < 80) return undefined;
    return `${Math.max(1, Math.ceil(wordCount / 220))} min read`;
};

const normalizeArticle = (article: NewsArticle): NewsArticle => {
    const content = article.content || article.summary || '';
    return {
        ...article,
        originalDate: new Date(article.originalDate),
        readTime: calculateReadTime(content),
    };
};

// Helper to extract image from RSS item
const extractImage = (item: any): string => {
    if (item.mediaContent) {
        if (Array.isArray(item.mediaContent)) {
            const validMedia = item.mediaContent.find((m: any) => m.$.medium === 'image' || m.$.type?.startsWith('image'));
            if (validMedia && validMedia.$.url) return validMedia.$.url;
            if (item.mediaContent[0]?.$.url) return item.mediaContent[0].$.url;
        } else if (item.mediaContent.$ && item.mediaContent.$.url) {
            return item.mediaContent.$.url;
        }
    }

    if (item.mediaThumbnail) {
        if (item.mediaThumbnail.$ && item.mediaThumbnail.$.url) return item.mediaThumbnail.$.url;
        if (item.mediaThumbnail.url) return item.mediaThumbnail.url;
    }

    if (item.enclosure && item.enclosure.url && item.enclosure.type?.startsWith('image')) {
        return item.enclosure.url;
    }

    if (item.contentEncoded) {
        const imgMatch = item.contentEncoded.match(/<img[^>]+src="([^">]+)"/);
        if (imgMatch) return imgMatch[1];
    }

    if (item.content) {
        const imgMatch = item.content.match(/<img[^>]+src="([^">]+)"/);
        if (imgMatch) return imgMatch[1];
    }

    const title = (item.title || "").toLowerCase();
    const summary = (item.contentSnippet || "").toLowerCase();
    const combined = title + " " + summary;

    if (combined.includes("marvel") || combined.includes("mcu") || combined.includes("avengers")) return "https://images.unsplash.com/photo-1635805737707-575885ab0820?q=80&w=800&auto=format&fit=crop";
    if (combined.includes("star wars") || combined.includes("jedi")) return "https://images.unsplash.com/photo-1579566346927-c68383817a25?q=80&w=800&auto=format&fit=crop";
    if (combined.includes("batman") || combined.includes("dc comics") || combined.includes("superman")) return "https://images.unsplash.com/photo-1509347528160-9a9e33742cd4?q=80&w=800&auto=format&fit=crop";
    if (combined.includes("netflix") || combined.includes("streaming")) return "https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?q=80&w=800&auto=format&fit=crop";
    if (combined.includes("disney")) return "https://images.unsplash.com/photo-1545569341-9eb8b30979d9?q=80&w=800&auto=format&fit=crop";
    if (combined.includes("horror") || combined.includes("scary")) return "https://images.unsplash.com/photo-1505635552518-3448ff116af3?q=80&w=800&auto=format&fit=crop";

    return "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=800&auto=format&fit=crop";
};

// Helper to calculate relative time
const getRelativeTime = (dateString: string): string => {
    const date = new Date(dateString);
    if (!Number.isFinite(date.getTime())) return "Recent";
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffInSeconds < 60) return "Just now";
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`;
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`;
    if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)}d ago`;
    return date.toLocaleDateString();
};

export const getStoredNews = (key: string = HOLLYWOOD_CACHE_KEY): CachedNews | null => {
    try {
        const stored = localStorage.getItem(key);
        if (!stored) return null;
        const parsed = JSON.parse(stored, (key, value) => {
            if (key === 'originalDate') return new Date(value);
            return value;
        }) as CachedNews;
        return {
            ...parsed,
            data: parsed.data.map(normalizeArticle),
        };
    } catch (e) {
        console.error("Failed to parse cached news", e);
        return null;
    }
}

export const storeNews = (news: NewsArticle[], key: string = HOLLYWOOD_CACHE_KEY) => {
    try {
        const cache: CachedNews = {
            timestamp: Date.now(),
            data: news
        };
        localStorage.setItem(key, JSON.stringify(cache));
    } catch (e) {
        console.error("Failed to store news in cache", e);
    }
}

export const clearCache = (key: string) => {
    try {
        localStorage.removeItem(key);
    } catch (e) {
        console.error("Failed to clear cache", e);
    }
}

export const isCacheStale = (timestamp: number): boolean => {
    return (Date.now() - timestamp) > CACHE_DURATION;
}

export const sortNewsByFreshness = (articles: NewsArticle[]): NewsArticle[] => {
    const now = new Date();
    const todayArticles: NewsArticle[] = [];
    const olderArticles: NewsArticle[] = [];

    articles.forEach(article => {
        const articleDate = new Date(article.originalDate);
        // Check if it's strictly today (local time of user/browser)
        if (articleDate.getDate() === now.getDate() &&
            articleDate.getMonth() === now.getMonth() &&
            articleDate.getFullYear() === now.getFullYear()) {
            todayArticles.push(article);
        } else {
            olderArticles.push(article);
        }
    });

    // Sort both groups by date descending (newest first)
    todayArticles.sort((a, b) => new Date(b.originalDate).getTime() - new Date(a.originalDate).getTime());
    olderArticles.sort((a, b) => new Date(b.originalDate).getTime() - new Date(a.originalDate).getTime());

    return [...todayArticles, ...olderArticles];
};

/**
 * Load the packaged fallback for one region. Each region has its own path and
 * timestamp so an International snapshot can never appear in Indian cinema.
 * A missing regional snapshot is a valid "no fallback" result.
 */
export const fetchNewsSnapshot = async (region: NewsRegion): Promise<CachedNews | null> => {
    try {
        const res = await fetch(REGION_SNAPSHOT_PATHS[region]);
        if (!res.ok) return null;
        const payload = await res.json() as NewsArticle[] | NewsSnapshotEnvelope;
        const data = Array.isArray(payload) ? payload : payload.data;
        if (!Array.isArray(data) || data.length === 0) return null;
        const articles = data.map(normalizeArticle);
        const newestArticleTimestamp = articles.reduce((newest, article) => {
            const timestamp = new Date(article.originalDate).getTime();
            return Number.isFinite(timestamp) ? Math.max(newest, timestamp) : newest;
        }, 0);

        const generatedAt = Array.isArray(payload) ? Number.NaN : Date.parse(payload.generatedAt || '');
        const lastModified = Date.parse(res.headers.get('last-modified') || '');
        return {
            timestamp: Number.isFinite(generatedAt)
                ? generatedAt
                : Number.isFinite(lastModified)
                    ? lastModified
                    : newestArticleTimestamp,
            data: articles,
        };
    } catch {
        return null;
    }
}

export const fetchSingleFeed = async (feedSource: { name: string, url: string }): Promise<NewsArticle[]> => {
    try {
        // Append timestamp to prevent caching
        const urlWithTimestamp = `${feedSource.url}${feedSource.url.includes('?') ? '&' : '?'}t=${Date.now()}`;
        const response = await fetch(CORS_PROXY + encodeURIComponent(urlWithTimestamp));
        const text = await response.text();
        const feed = await parser.parseString(text);

        return feed.items.map((item: any): NewsArticle | null => {
            const rawContent = item.contentEncoded || item.content || item.summary || item.contentSnippet || "";
            const id = item.guid || item.link;
            if (!id) return null;

            const content = cleanContent(rawContent);

            return {
                id,
                title: item.title || "Untitled",
                summary: cleanSummary(rawContent),
                content,
                imageUrl: extractImage(item),
                sourceName: feedSource.name,
                sourceUrl: item.link || "",
                publishedAt: getRelativeTime(item.pubDate),
                readTime: calculateReadTime(content),
                originalDate: item.pubDate ? new Date(item.pubDate) : new Date(),
            };
        }).filter((item): item is NewsArticle => item !== null);

    } catch (error) {
        console.warn(`Failed to fetch RSS feed for ${feedSource.name}:`, error);
        return [];
    }
};

const fetchHollywoodReporterIndia = async (): Promise<NewsArticle[]> => {
    try {
        const response = await fetch(CORS_PROXY + encodeURIComponent("https://hollywoodreporterindia.com/"));
        const html = await response.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");

        const articles: NewsArticle[] = [];

        // Select all card containers
        const cards = doc.querySelectorAll('div[class*="Home_card"]');

        cards.forEach((card) => {
            try {
                const linkElement = card.closest('a') || card.querySelector('a');
                const relativeLink = linkElement?.getAttribute('href');
                if (!relativeLink) return;

                const link = relativeLink.startsWith('http') ? relativeLink : `https://hollywoodreporterindia.com${relativeLink}`;

                const titleElement = card.querySelector('h3') || card.querySelector('[class*="Home_desc"]');
                const title = titleElement?.textContent?.trim() || "Untitled";

                const imgElement = card.querySelector('img');
                let imageUrl = imgElement?.getAttribute('src') || imgElement?.getAttribute('data-src') || "";

                // Handle Next.js optimized images
                if (imageUrl.startsWith('/_next/image')) {
                    const urlParam = new URLSearchParams(imageUrl.split('?')[1]).get('url');
                    if (urlParam) {
                        imageUrl = decodeURIComponent(urlParam);
                    } else {
                        imageUrl = `https://hollywoodreporterindia.com${imageUrl}`;
                    }
                } else if (imageUrl && !imageUrl.startsWith('http')) {
                    imageUrl = `https://hollywoodreporterindia.com${imageUrl}`;
                }

                const dateElement = card.querySelector('[class*="Home_timeline"]') || card.querySelector('[class*="Home_smallTime"]');
                const dateStr = dateElement?.textContent?.trim() || "";

                // Skip if missing critical data
                if (!title || !link) return;

                articles.push({
                    id: link,
                    title,
                    summary: title, // Summary is often same as title in these cards
                    content: title,
                    imageUrl: imageUrl || "https://images.unsplash.com/photo-1598899134739-24c46f58b8c0?q=80&w=800&auto=format&fit=crop",
                    sourceName: "Hollywood Reporter India",
                    sourceUrl: link,
                    publishedAt: dateStr ? getRelativeTime(dateStr) : "Recent",
                    readTime: undefined,
                    originalDate: new Date(), // We don't have exact date easily
                });
            } catch (e) {
                console.warn("Error parsing HR India card", e);
            }
        });

        return articles;
    } catch (e) {
        console.error("Failed to scrape Hollywood Reporter India", e);
        return [];
    }
};

export const fetchFeed = async (feedSource: { name: string, url: string }): Promise<NewsArticle[]> => {
    if (feedSource.name === "Hollywood Reporter India") {
        return fetchHollywoodReporterIndia();
    }
    return fetchSingleFeed(feedSource);
}
