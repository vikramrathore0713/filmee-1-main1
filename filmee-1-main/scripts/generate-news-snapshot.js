import fs from 'fs';
import path from 'path';
import Parser from 'rss-parser';
import { fileURLToPath } from 'url';

// Setup for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

const HOLLYWOOD_FEEDS = [
  { name: "Screen Rant", url: "https://screenrant.com/feed/" },
  { name: "Collider", url: "https://collider.com/feed/" },
  { name: "Variety", url: "https://variety.com/feed/" },
  { name: "Deadline", url: "https://deadline.com/feed/" },
  { name: "MovieWeb", url: "https://movieweb.com/feed/" },
  { name: "LRM Online", url: "https://lrmonline.com/feed/" },
  { name: "Consequence", url: "https://consequence.net/feed/" },
  { name: "E! Online", url: "https://www.eonline.com/syndication/rssfeeds/topstories.xml" }
];

const BOLLYWOOD_FEEDS = [
  { name: "Pinkvilla", url: "https://www.pinkvilla.com/rss.xml" },
  { name: "Bollywood Hungama", url: "https://www.bollywoodhungama.com/rss/news.xml" },
  { name: "Koimoi", url: "https://www.koimoi.com/category/bollywood-news/feed/" },
  { name: "Filmfare", url: "https://www.filmfare.com/feeds/feeds.xml" },
];

// Helper to strip HTML tags (Node.js version)
const stripHtml = (html) => {
   if (!html) return "";
   return html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
};

const cleanText = (htmlContent, isSummary = false) => {
  let text = stripHtml(htmlContent);
  
  // Cleanup artifacts
  text = text.replace(/^\.{2,}\s*/, "");
  text = text.replace(/Read More.*$/i, "");
  text = text.replace(/Continue reading.*$/i, "");
  text = text.replace(/Click here for more.*$/i, "");
  text = text.replace(/The post.*appeared first on.*$/i, "");
  text = text.replace(/\[\…\]/g, "");
  text = text.replace(/\[\.\.\.\]/g, "");
  text = text.replace(/(\.{2,}|…)$/, "");

  if (isSummary) {
      const maxLength = 200;
      if (text.length > maxLength) {
          text = text.substring(0, maxLength);
      }
  }

  // Ensure clean ending
  if (text.length > 50 && !/[.!?]$/.test(text)) {
      const endings = ['. ', '! ', '? '];
      let maxIndex = -1;
      for (const end of endings) {
          const idx = text.lastIndexOf(end);
          if (idx > maxIndex) maxIndex = idx;
      }
      if (maxIndex > text.length * 0.8) {
          text = text.substring(0, maxIndex + 1);
      } else {
          text += ".";
      }
  }
  return text;
};

const extractImage = (item) => {
  if (item.mediaContent) {
     if (Array.isArray(item.mediaContent)) {
         const validMedia = item.mediaContent.find((m) => m.$.medium === 'image' || m.$.type?.startsWith('image'));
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

  // Fallback
  return "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=800&auto=format&fit=crop"; 
};

const calculateReadTime = (content) => {
    const words = content.trim().split(/\s+/).filter(Boolean).length;
    return words < 80 ? undefined : `${Math.max(1, Math.ceil(words / 220))} min read`;
};

async function generateSnapshot(region, sources, fileName) {
    console.log(`Fetching ${region} news feeds...`);
    const allNews = [];

    const promises = sources.map(async (source) => {
        try {
            // In Node, we can fetch directly without CORS proxy
            const feed = await parser.parseURL(source.url);
            
            const items = feed.items.map(item => {
                const rawContent = item.contentEncoded || item.content || item.summary || item.contentSnippet || "";
                const content = cleanText(rawContent, false);
                return {
                    id: item.guid || item.link || Math.random().toString(36).substr(2, 9),
                    title: item.title || "Untitled",
                    summary: cleanText(rawContent, true),
                    content,
                    imageUrl: extractImage(item),
                    sourceName: source.name,
                    sourceUrl: item.link || "",
                    publishedAt: new Date(item.pubDate).toLocaleDateString(), // Simple date for static
                    readTime: calculateReadTime(content),
                    originalDate: item.pubDate ? new Date(item.pubDate).toISOString() : new Date().toISOString(),
                };
            });
            return items;
        } catch (e) {
            console.error(`Error fetching ${source.name}:`, e.message);
            return [];
        }
    });

    const results = await Promise.all(promises);
    results.forEach(r => allNews.push(...r));
    
    // Sort
    allNews.sort((a, b) => new Date(b.originalDate) - new Date(a.originalDate));
    
    // Take top 50. Never replace a last-good snapshot with an empty result.
    const snapshot = allNews.slice(0, 50);
    if (snapshot.length === 0) {
        console.warn(`No ${region} articles were fetched; keeping the existing snapshot.`);
        return;
    }
    
    // Ensure public dir exists
    const publicDir = path.join(__dirname, '../public');
    if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });

    const payload = {
        generatedAt: new Date().toISOString(),
        region,
        data: snapshot,
    };
    fs.writeFileSync(path.join(publicDir, fileName), JSON.stringify(payload));
    console.log(`${region} snapshot generated with ${snapshot.length} articles.`);
}

await Promise.all([
    generateSnapshot('hollywood', HOLLYWOOD_FEEDS, 'news_snapshot.json'),
    generateSnapshot('bollywood', BOLLYWOOD_FEEDS, 'news_snapshot_bollywood.json'),
]);
