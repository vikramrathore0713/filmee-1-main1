const DEFAULT_IMAGE = "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=800&auto=format&fit=crop";
const MAX_ARTICLES = 50;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

const NEWS_FEEDS = Object.freeze({
    hollywood: [
        { name: "Screen Rant", url: "https://screenrant.com/feed/" },
        { name: "Collider", url: "https://collider.com/feed/" },
        { name: "Variety", url: "https://variety.com/feed/" },
        { name: "Deadline", url: "https://deadline.com/feed/" },
        { name: "MovieWeb", url: "https://movieweb.com/feed/" },
        { name: "LRM Online", url: "https://lrmonline.com/feed/" },
        { name: "Consequence", url: "https://consequence.net/feed/" },
        { name: "E! Online", url: "https://www.eonline.com/syndication/rssfeeds/topstories.xml" },
    ],
    bollywood: [
        { name: "Pinkvilla", url: "https://www.pinkvilla.com/rss.xml" },
        { name: "Bollywood Hungama", url: "https://www.bollywoodhungama.com/rss/news.xml" },
        { name: "Koimoi", url: "https://www.koimoi.com/category/bollywood-news/feed/" },
        { name: "Filmfare", url: "https://www.filmfare.com/feeds/feeds.xml" },
    ],
});

const ENTITY_MAP = Object.freeze({
    amp: "&",
    apos: "'",
    gt: ">",
    hellip: "…",
    ldquo: "“",
    lsquo: "‘",
    lt: "<",
    nbsp: " ",
    quot: '"',
    rdquo: "”",
    rsquo: "’",
});

function decodeEntities(value = "") {
    return String(value).replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
        if (entity[0] === "#") {
            const isHex = entity[1]?.toLowerCase() === "x";
            const codePoint = Number.parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10);
            if (Number.isFinite(codePoint)) {
                try { return String.fromCodePoint(codePoint); } catch { return match; }
            }
        }
        return ENTITY_MAP[entity.toLowerCase()] || match;
    });
}

function plainText(value = "") {
    return decodeEntities(String(value)
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .trim();
}

function cleanContent(value = "", maximumLength = 1_600) {
    let text = plainText(value)
        .replace(/(?:Read more|Continue reading|Click here for more).*$/i, "")
        .replace(/The post .* appeared first on .*$/i, "")
        .replace(/\[(?:…|\.\.\.)\]/g, "")
        .trim();
    if (text.length > maximumLength) {
        text = text.slice(0, maximumLength);
        const sentenceEnd = Math.max(text.lastIndexOf(". "), text.lastIndexOf("! "), text.lastIndexOf("? "));
        text = sentenceEnd > maximumLength * 0.6 ? text.slice(0, sentenceEnd + 1) : `${text.trimEnd()}…`;
    }
    return text;
}

function summaryFrom(value = "") {
    const text = cleanContent(value, 220);
    return text.length > 200 ? `${text.slice(0, 199).trimEnd()}…` : text;
}

function tagValue(block, names) {
    for (const name of names) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i"));
        if (match) return match[1].trim();
    }
    return "";
}

function attributeValue(block, tagNames, attribute) {
    const tags = tagNames.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    const match = block.match(new RegExp(`<(?:${tags})\\b[^>]*\\b${attribute}=["']([^"']+)["'][^>]*>`, "i"));
    return match ? decodeEntities(match[1].trim()) : "";
}

function safeHttpUrl(value) {
    try {
        const url = new URL(plainText(value));
        return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
    } catch {
        return "";
    }
}

function relativeTime(date, now = new Date()) {
    const milliseconds = now.getTime() - date.getTime();
    if (!Number.isFinite(milliseconds) || milliseconds < 0) return "Recent";
    const minutes = Math.floor(milliseconds / 60_000);
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function readTime(content) {
    const words = content.split(/\s+/).filter(Boolean).length;
    return words < 80 ? undefined : `${Math.max(1, Math.ceil(words / 220))} min read`;
}

function parseFeed(xml, source, now = new Date()) {
    const rssItems = String(xml).match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
    const atomEntries = rssItems.length === 0
        ? String(xml).match(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi) || []
        : [];

    return [...rssItems, ...atomEntries].map((block) => {
        const title = plainText(tagValue(block, ["title"]));
        const text = tagValue(block, ["content:encoded", "content", "summary", "description"]);
        const content = cleanContent(text);
        const textLink = tagValue(block, ["link"]);
        const sourceUrl = safeHttpUrl(textLink) || safeHttpUrl(attributeValue(block, ["link"], "href"));
        const guid = plainText(tagValue(block, ["guid", "id"]));
        const dateValue = plainText(tagValue(block, ["pubDate", "published", "updated", "dc:date"]));
        const parsedDate = new Date(dateValue);
        const originalDate = Number.isFinite(parsedDate.getTime()) ? parsedDate : now;
        const mediaImage = attributeValue(block, ["media:content", "media:thumbnail", "enclosure"], "url");
        const embeddedImage = attributeValue(text, ["img"], "src");
        const imageUrl = safeHttpUrl(mediaImage) || safeHttpUrl(embeddedImage) || DEFAULT_IMAGE;
        const id = guid || sourceUrl;

        if (!id || !title || !sourceUrl) return null;
        return {
            id,
            title,
            summary: summaryFrom(text),
            content: content || summaryFrom(text),
            imageUrl,
            sourceName: source.name,
            sourceUrl,
            publishedAt: relativeTime(originalDate, now),
            readTime: readTime(content),
            originalDate: originalDate.toISOString(),
        };
    }).filter(Boolean);
}

function normalizeSnapshotArticle(article, now = new Date()) {
    if (!article || typeof article !== "object") return null;
    const sourceUrl = safeHttpUrl(article.sourceUrl);
    const originalDate = new Date(article.originalDate || 0);
    if (!article.id || !article.title || !sourceUrl || !Number.isFinite(originalDate.getTime())) return null;
    const content = cleanContent(article.content || article.summary || "");
    return {
        id: String(article.id),
        title: plainText(article.title),
        summary: summaryFrom(article.summary || content),
        content,
        imageUrl: safeHttpUrl(article.imageUrl) || DEFAULT_IMAGE,
        sourceName: plainText(article.sourceName || "Cinema news"),
        sourceUrl,
        publishedAt: relativeTime(originalDate, now),
        readTime: article.readTime || readTime(content),
        originalDate: originalDate.toISOString(),
    };
}

async function fetchSource(source, { fetchImpl, timeoutMs, now }) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetchImpl(source.url, {
            headers: {
                Accept: "application/atom+xml, application/rss+xml, application/xml, text/xml;q=0.9",
                "User-Agent": "FilmeeNews/1.0 (+https://filmee.app)",
            },
            signal: controller.signal,
        });
        if (!response.ok) return [];
        const declaredLength = Number(response.headers?.get?.("content-length") || 0);
        if (declaredLength > MAX_RESPONSE_BYTES) return [];
        const xml = (await response.text()).slice(0, MAX_RESPONSE_BYTES);
        return parseFeed(xml, source, now);
    } catch {
        return [];
    } finally {
        clearTimeout(timeout);
    }
}

async function aggregateNews(region, options = {}) {
    if (!Object.prototype.hasOwnProperty.call(NEWS_FEEDS, region)) {
        const error = new Error("Invalid news region");
        error.code = "INVALID_REGION";
        throw error;
    }

    const fetchImpl = options.fetchImpl || globalThis.fetch;
    const now = options.now instanceof Date ? options.now : new Date();
    const timeoutMs = options.timeoutMs || 4_500;
    if (typeof fetchImpl !== "function") throw new Error("A fetch implementation is required");

    const results = await Promise.all(NEWS_FEEDS[region].map(source => (
        fetchSource(source, { fetchImpl, timeoutMs, now })
    )));
    const liveArticles = Array.from(new Map(
        results.flat().map(article => [article.sourceUrl || article.id, article]),
    ).values())
        .sort((a, b) => b.originalDate.localeCompare(a.originalDate))
        .slice(0, MAX_ARTICLES);

    if (liveArticles.length > 0) {
        return { region, generatedAt: now.toISOString(), stale: false, data: liveArticles };
    }

    const snapshot = await options.loadSnapshot?.(region);
    const snapshotData = Array.isArray(snapshot) ? snapshot : snapshot?.data;
    const fallbackArticles = (Array.isArray(snapshotData) ? snapshotData : [])
        .map(article => normalizeSnapshotArticle(article, now))
        .filter(Boolean)
        .sort((a, b) => b.originalDate.localeCompare(a.originalDate))
        .slice(0, MAX_ARTICLES);
    if (fallbackArticles.length === 0) return null;

    const generatedAtValue = Array.isArray(snapshot) ? "" : snapshot?.generatedAt;
    const generatedAt = Number.isFinite(Date.parse(generatedAtValue || ""))
        ? new Date(generatedAtValue).toISOString()
        : fallbackArticles[0].originalDate;
    return { region, generatedAt, stale: true, data: fallbackArticles };
}

module.exports = {
    MAX_ARTICLES,
    NEWS_FEEDS,
    aggregateNews,
    cleanContent,
    normalizeSnapshotArticle,
    parseFeed,
};
