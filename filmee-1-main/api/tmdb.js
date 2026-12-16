import { serveTmdbArtwork } from '../server/tmdb-artwork.js';

const TMDB_API_BASE = "https://api.themoviedb.org/3";
const ALLOWED_ENDPOINT = /^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/;

const getSingleValue = (value) => Array.isArray(value) ? value[0] : value;

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (req.query?.image !== undefined) return serveTmdbArtwork(req, res);

  const tmdbKey = (process.env.TMDB_KEY || process.env.TMDB_API_KEY || "").trim();
  if (!tmdbKey) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({
      error: "TMDB is not configured on the server. Set TMDB_KEY in Vercel.",
    });
  }

  const endpointValue = getSingleValue(req.query?.endpoint);
  const endpoint = typeof endpointValue === "string" ? endpointValue.trim() : "";

  if (!ALLOWED_ENDPOINT.test(endpoint)) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(400).json({ error: "Invalid or missing TMDB endpoint" });
  }

  const url = new URL(`${TMDB_API_BASE}${endpoint}`);
  url.searchParams.set("api_key", tmdbKey);

  for (const [key, rawValue] of Object.entries(req.query || {})) {
    if (key === "endpoint" || key === "api_key" || rawValue == null) continue;

    const values = Array.isArray(rawValue) ? rawValue : [rawValue];
    for (const value of values) {
      url.searchParams.append(key, String(value));
    }
  }

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    const body = await response.text();

    res.setHeader("Content-Type", response.headers.get("content-type") || "application/json; charset=utf-8");

    if (!response.ok) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(response.status).send(body);
    }

    const media = /^\/(movie|tv)\/\d+(?:\/(videos|images))?$/.test(endpoint)
      && (/\/(videos|images)$/.test(endpoint) || url.searchParams.get('append_to_response')?.split(',').some(part => part === 'images' || part === 'videos'));
    res.setHeader("Cache-Control", media
      ? "public, max-age=0, s-maxage=300, must-revalidate"
      : "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).send(body);
  } catch (error) {
    console.error("TMDB proxy request failed", error);
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "TMDB is temporarily unavailable" });
  }
}
