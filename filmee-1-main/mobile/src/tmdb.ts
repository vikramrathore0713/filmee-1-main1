import { config } from "./config";

export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";
export const TMDB_BACKDROP_BASE = "https://image.tmdb.org/t/p/w780";

const TMDB_API = "https://api.themoviedb.org/3";

export type TmdbMedia = {
  id: string;
  title: string;
  mediaType: "movie" | "tv" | "person";
  poster?: string;
  backdrop?: string;
  year?: number;
  rating?: number;
  overview?: string;
  releaseDate?: string;
};

export async function fetchTMDB(endpoint: string, params: Record<string, string> = {}) {
  if (!config.tmdbApiKey) {
    throw new Error("Missing EXPO_PUBLIC_TMDB_API_KEY");
  }

  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = new URL(`${TMDB_API}${cleanEndpoint}`);
  url.searchParams.set("api_key", config.tmdbApiKey);

  Object.entries(params).forEach(([key, value]) => {
    if (value) url.searchParams.set(key, value);
  });

  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(`TMDB ${response.status}: ${response.statusText}`);
  }

  return response.json();
}

export function mapTmdbItem(item: any): TmdbMedia | null {
  const mediaType = item.media_type ?? (item.first_air_date ? "tv" : "movie");
  if (!["movie", "tv", "person"].includes(mediaType)) return null;

  const title = mediaType === "movie" ? item.title : item.name ?? item.title;
  if (!title) return null;

  const date = item.release_date ?? item.first_air_date;
  const posterPath = mediaType === "person" ? item.profile_path : item.poster_path;

  return {
    id: String(item.id),
    title,
    mediaType,
    poster: posterPath ? `${TMDB_IMAGE_BASE}${posterPath}` : undefined,
    backdrop: item.backdrop_path ? `${TMDB_BACKDROP_BASE}${item.backdrop_path}` : undefined,
    year: date ? Number.parseInt(String(date).slice(0, 4), 10) : undefined,
    rating: typeof item.vote_average === "number" ? Number(item.vote_average.toFixed(1)) : undefined,
    overview: item.overview || item.known_for_department || "No description available.",
    releaseDate: date
  };
}
