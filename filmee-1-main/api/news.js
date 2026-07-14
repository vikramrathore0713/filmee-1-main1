import fs from "node:fs/promises";
import path from "node:path";
import newsAggregation from "../functions/newsAggregation.js";

const { aggregateNews } = newsAggregation;
const SNAPSHOTS = {
  hollywood: "news_snapshot.json",
  bollywood: "news_snapshot_bollywood.json",
};

const singleQueryValue = (value) => Array.isArray(value) ? value[0] : value;

const loadSnapshot = async (region) => {
  const fileName = SNAPSHOTS[region];
  if (!fileName) return null;
  try {
    const contents = await fs.readFile(path.join(process.cwd(), "public", fileName), "utf8");
    return JSON.parse(contents);
  } catch {
    return null;
  }
};

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const region = String(singleQueryValue(req.query?.region) || "").toLowerCase();
  if (region !== "hollywood" && region !== "bollywood") {
    res.setHeader("Cache-Control", "no-store");
    return res.status(400).json({ error: "region must be hollywood or bollywood" });
  }

  try {
    const payload = await aggregateNews(region, { loadSnapshot });
    if (!payload) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(503).json({ error: "Cinema news is temporarily unavailable" });
    }
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=600, stale-while-revalidate=86400");
    return res.status(200).json(payload);
  } catch (error) {
    console.error("News aggregation failed", error);
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({ error: "Cinema news is temporarily unavailable" });
  }
}
