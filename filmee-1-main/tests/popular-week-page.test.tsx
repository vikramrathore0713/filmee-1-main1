import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import VideosPage from "../pages/Videos";
import type { PopularWeekTitle } from "../services/popularWeekService";

const { fetchPopularWeekMock } = vi.hoisted(() => ({
  fetchPopularWeekMock: vi.fn(),
}));

vi.mock("../services/popularWeekService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/popularWeekService")>();
  return {
    ...actual,
    fetchPopularWeek: fetchPopularWeekMock,
  };
});

vi.mock("../components/GlassHeader", () => ({
  GlassHeader: () => <header aria-label="Filmee header" />,
}));

const popularTitles: PopularWeekTitle[] = [
  {
    id: 101,
    mediaType: "movie",
    title: "Popular Film",
    posterPath: "/popular-film.jpg",
    year: "2026",
    score: 87,
    rank: 1,
  },
  {
    id: 202,
    mediaType: "tv",
    title: "Popular Series",
    posterPath: "/popular-series.jpg",
    year: "2025",
    score: 72,
    rank: 2,
  },
];

function LocationProbe() {
  return <output aria-label="Current route">{useLocation().pathname}</output>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/videos"]}>
      <VideosPage />
      <LocationProbe />
    </MemoryRouter>,
  );
}

describe("Popular week page", () => {
  beforeEach(() => {
    fetchPopularWeekMock.mockReset();
    fetchPopularWeekMock.mockResolvedValue(popularTitles);
  });

  it("renders a compact mixed-media grid with percentage scores and no visible page title", async () => {
    renderPage();

    expect(await screen.findByText("Popular Film")).toBeInTheDocument();
    expect(screen.getByText("Popular Series")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Popular movies and series this week" })).toHaveClass("sr-only");
    expect(screen.getByText("87%")).toBeInTheDocument();
    expect(screen.getByText("72%")).toBeInTheDocument();
    expect(screen.queryByText(/tmdb/i)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("★");
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  });

  it("filters the weekly ranking between all titles, movies, and series", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Popular Film");

    await user.click(screen.getByRole("button", { name: "Movies" }));
    expect(screen.getByText("Popular Film")).toBeInTheDocument();
    expect(screen.queryByText("Popular Series")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Movies" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Series" }));
    expect(screen.queryByText("Popular Film")).not.toBeInTheDocument();
    expect(screen.getByText("Popular Series")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("Popular Film")).toBeInTheDocument();
    expect(screen.getByText("Popular Series")).toBeInTheDocument();
  });

  it.each([
    ["Open Popular Film, movie details", "/movie/101"],
    ["Open Popular Series, series details", "/tv/202"],
  ])("routes %s to the exact detail page", async (buttonName, expectedRoute) => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: buttonName }));

    expect(screen.getByLabelText("Current route")).toHaveTextContent(expectedRoute);
  });

  it("offers a working retry after the weekly request fails", async () => {
    const user = userEvent.setup();
    fetchPopularWeekMock
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(popularTitles);
    renderPage();

    expect(await screen.findByText("Popular titles could not be loaded right now.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(fetchPopularWeekMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Popular Film")).toBeInTheDocument();
  });
});
