import { describe, expect, it } from "vitest";
import { normalizePopularWeekPages } from "../services/popularWeekService";

describe("normalizePopularWeekPages", () => {
  it('preserves normalized original languages from TMDB lists without requiring title details', () => {
    const titles = normalizePopularWeekPages([{ results: [
      { id: 1, media_type: 'movie', title: 'Translated title', poster_path: '/one.jpg', original_language: ' HI ' },
      { id: 2, media_type: 'tv', name: 'Series', poster_path: '/two.jpg', original_language: 'en' },
      { id: 3, media_type: 'movie', title: 'Silent film', poster_path: '/three.jpg', original_language: 'xx' },
      { id: 4, media_type: 'movie', title: 'Missing metadata', poster_path: '/four.jpg' },
    ] }]);
    expect(titles.map(title => title.originalLanguage)).toEqual(['hi', 'en', undefined, undefined]);
  });
  it("keeps ranked movies and series while removing unsupported or incomplete results", () => {
    const results = normalizePopularWeekPages([
      {
        results: [
          { id: 10, media_type: "movie", title: "First Film", poster_path: "/one.jpg", release_date: "2026-06-20", vote_average: 8.74 },
          { id: 11, media_type: "person", name: "Someone", poster_path: "/person.jpg" },
          { id: 12, media_type: "tv", name: "First Series", poster_path: "/two.jpg", first_air_date: "2025-01-01", vote_average: 7.23 },
          { id: 13, media_type: "movie", title: "Adult title", poster_path: "/adult.jpg", adult: true },
          { id: 14, media_type: "movie", title: "No poster", poster_path: null },
        ],
      },
      {
        results: [
          { id: 10, media_type: "movie", title: "Duplicate", poster_path: "/duplicate.jpg" },
          { id: 15, media_type: "tv", name: "Second Series", poster_path: "/three.jpg", vote_average: 0 },
        ],
      },
    ]);

    expect(results).toEqual([
      expect.objectContaining({ id: 10, mediaType: "movie", title: "First Film", year: "2026", score: 87, rank: 1 }),
      expect.objectContaining({ id: 12, mediaType: "tv", title: "First Series", year: "2025", score: 72, rank: 2 }),
      expect.objectContaining({ id: 15, mediaType: "tv", title: "Second Series", year: "TBA", score: null, rank: 3 }),
    ]);
  });
});
