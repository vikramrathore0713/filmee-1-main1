import { fetchTMDB } from "./tmdbService";

export type PopularMediaType = "movie" | "tv";

interface TMDBTrendingResult {
  id?: number;
  media_type?: string;
  title?: string | null;
  name?: string | null;
  poster_path?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  vote_average?: number | null;
  adult?: boolean;
}

interface TMDBTrendingPage {
  results?: TMDBTrendingResult[];
}

export interface PopularWeekTitle {
  id: number;
  mediaType: PopularMediaType;
  title: string;
  posterPath: string;
  year: string;
  score: number | null;
  rank: number;
}

export function normalizePopularWeekPages(pages: TMDBTrendingPage[]): PopularWeekTitle[] {
  const seen = new Set<string>();
  const titles: PopularWeekTitle[] = [];

  for (const result of pages.flatMap((page) => page.results ?? [])) {
    if (
      typeof result.id !== "number" ||
      (result.media_type !== "movie" && result.media_type !== "tv") ||
      result.adult === true ||
      !result.poster_path
    ) {
      continue;
    }

    const title = (result.media_type === "movie" ? result.title : result.name)?.trim();
    if (!title) continue;

    const key = `${result.media_type}:${result.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const date = result.media_type === "movie" ? result.release_date : result.first_air_date;
    const voteAverage = result.vote_average;

    titles.push({
      id: result.id,
      mediaType: result.media_type,
      title,
      posterPath: result.poster_path,
      year: date?.slice(0, 4) || "TBA",
      score: typeof voteAverage === "number" && voteAverage > 0
        ? Math.min(100, Math.max(0, Math.round(voteAverage * 10)))
        : null,
      rank: titles.length + 1,
    });
  }

  return titles;
}

export async function fetchPopularWeek(signal?: AbortSignal): Promise<PopularWeekTitle[]> {
  const pages = await Promise.all([
    fetchTMDB("/trending/all/week", { language: "en-US", page: "1" }, signal),
    fetchTMDB("/trending/all/week", { language: "en-US", page: "2" }, signal),
  ]) as TMDBTrendingPage[];

  return normalizePopularWeekPages(pages);
}
