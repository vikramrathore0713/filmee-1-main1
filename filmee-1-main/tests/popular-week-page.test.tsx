import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import VideosPage from "../pages/Videos";
import type { PopularWeekTitle } from "../services/popularWeekService";

const { fetchPopularWeekMock, fetchUpcomingPopularMoviesMock, fetchNewReleasesMock, getMovieInterestCountsMock, readUpcomingCacheMock } = vi.hoisted(() => ({
  readUpcomingCacheMock: vi.fn(),
  fetchPopularWeekMock: vi.fn(),
  fetchUpcomingPopularMoviesMock: vi.fn(),
  fetchNewReleasesMock: vi.fn(),
  getMovieInterestCountsMock: vi.fn(),
}));

vi.mock("../mockDb", () => ({
  TMDB_IMAGE_BASE: "https://image.tmdb.org/t/p/w500",
  mockDb: { currentUser: null, getMovieInterestCounts: getMovieInterestCountsMock },
}));

vi.mock("../services/newReleasesService", async (importOriginal) => ({
  ...await importOriginal<typeof import("../services/newReleasesService")>(),
  fetchNewReleases: fetchNewReleasesMock,
  readNewReleasesCache: () => undefined,
}));

vi.mock("../services/upcomingPopularService", () => ({
  fetchUpcomingPopularMovies: fetchUpcomingPopularMoviesMock,
  readUpcomingPopularCache: readUpcomingCacheMock,
}));

vi.mock("../services/popularWeekService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/popularWeekService")>();
  return {
    ...actual,
    fetchPopularWeek: fetchPopularWeekMock,
  };
});

const popularTitles: PopularWeekTitle[] = [
  {
    id: 101,
    mediaType: "movie",
    title: "Popular Film",
    posterPath: "/popular-film.jpg",
    year: "2026",
    score: 87,
    rank: 1,
    originalLanguage: 'en',
  },
  {
    id: 202,
    mediaType: "tv",
    title: "Popular Series",
    posterPath: "/popular-series.jpg",
    year: "2025",
    score: 72,
    rank: 2,
    originalLanguage: 'hi',
  },
];

const upcomingTitles: PopularWeekTitle[] = [{
  id: 303, mediaType: "movie", title: "Upcoming Film", posterPath: "/upcoming.jpg",
  year: "2026", releaseDate: "2026-11-20", score: null, rank: 1,
  originalLanguage: 'ta',
}];

const recentDate = new Date();
const recentDay = [recentDate.getFullYear(), String(recentDate.getMonth() + 1).padStart(2, "0"), String(recentDate.getDate()).padStart(2, "0")].join("-");
const newTitles: PopularWeekTitle[] = [{
  id: 404, mediaType: "movie", title: "New Indian Film", posterPath: "/new.jpg",
  year: String(recentDate.getFullYear()), releaseDate: recentDay, score: null, rank: 1,
  originalLanguage: 'hi',
}, {
  id: 405, mediaType: "movie", title: "New Hollywood Film", posterPath: "/new-us.jpg",
  year: String(recentDate.getFullYear()), releaseDate: recentDay, score: null, rank: 2,
  originalLanguage: 'en',
}];

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="Current route">{location.pathname}{location.search}</output>;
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
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    fetchPopularWeekMock.mockReset();
    fetchPopularWeekMock.mockResolvedValue(popularTitles);
    readUpcomingCacheMock.mockReset();
    fetchUpcomingPopularMoviesMock.mockReset();
    fetchUpcomingPopularMoviesMock.mockResolvedValue(upcomingTitles);
    getMovieInterestCountsMock.mockReset().mockResolvedValue({ '303': 45 });
    fetchNewReleasesMock.mockReset();
    fetchNewReleasesMock.mockResolvedValue(newTitles);
    // Existing chart checks exercise a remembered Trending view.
    sessionStorage.setItem("filmee:view:popular:guest:filter", JSON.stringify("all"));
  });

  it('offers only loaded languages, filters without changing ranks, and restores all languages without a request', async () => {
    const user = userEvent.setup();
    fetchPopularWeekMock.mockResolvedValue([...popularTitles, {
      ...popularTitles[0], id: 999, title: 'Unknown language film', originalLanguage: undefined, rank: 3,
    }]);
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Trending language', exact: true }));
    const menu = screen.getByRole('menu', { name: 'Trending language' });
    expect(within(menu).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['All languages', 'English', 'Hindi']);
    expect(within(menu).queryByText('Tamil')).not.toBeInTheDocument();
    await user.click(within(menu).getByRole('menuitem', { name: 'Hindi' }));
    expect(screen.getByText('Popular Series')).toBeVisible();
    expect(screen.getByLabelText('Rank 2')).toHaveTextContent('02');
    expect(screen.queryByText('Popular Film')).not.toBeInTheDocument();
    expect(screen.queryByText('Unknown language film')).not.toBeInTheDocument();
    expect(screen.getByText('1 title')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Trending language: Hindi' }));
    expect(screen.getByRole('menuitem', { name: 'English' })).toBeVisible();
    await user.click(screen.getByRole('menuitem', { name: 'All languages' }));
    expect(screen.getByText('Unknown language film')).toBeVisible();
    expect(fetchPopularWeekMock).toHaveBeenCalledTimes(1);
  });

  it('shows a loading hint for an unopened chart and updates options when that chart arrives', async () => {
    const user = userEvent.setup();
    let finishRequest!: (titles: PopularWeekTitle[]) => void;
    fetchUpcomingPopularMoviesMock.mockImplementationOnce(() => new Promise(resolve => { finishRequest = resolve; }));
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Upcoming language', exact: true }));
    expect(screen.getByRole('menuitem', { name: 'All languages' })).toBeVisible();
    expect(screen.getByText('Loading languages…')).toBeVisible();
    finishRequest(upcomingTitles);
    expect(await screen.findByRole('menuitem', { name: 'Tamil' })).toBeVisible();
    expect(screen.queryByText('Loading languages…')).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Tamil' }));
    expect(screen.getByText('Upcoming Film')).toBeVisible();
  });

  it('keeps the three section languages independent and remembers selections on return', async () => {
    const user = userEvent.setup();
    sessionStorage.clear();
    const view = renderPage();
    await screen.findByText('New Indian Film');
    await user.click(screen.getByRole('button', { name: 'New releases language', exact: true }));
    await user.click(screen.getByRole('menuitem', { name: 'Hindi' }));
    expect(screen.queryByText('New Hollywood Film')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trending language', exact: true }));
    await screen.findByRole('menuitem', { name: 'English' });
    await user.click(screen.getByRole('menuitem', { name: 'English' }));
    expect(screen.getByText('Popular Film')).toBeVisible();
    expect(screen.queryByText('Popular Series')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Upcoming language', exact: true }));
    await screen.findByRole('menuitem', { name: 'Tamil' });
    expect(screen.queryByRole('menuitem', { name: 'Hindi' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Tamil' }));
    expect(screen.getByText('Upcoming Film')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'New releases', exact: true }));
    expect(await screen.findByText('New Indian Film')).toBeVisible();
    expect(screen.queryByText('New Hollywood Film')).not.toBeInTheDocument();
    view.unmount();
    renderPage();
    await screen.findByText('New Indian Film');
    expect(screen.getByRole('button', { name: 'New releases language: Hindi' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Trending', exact: true }));
    expect(await screen.findByText('Popular Film')).toBeVisible();
    expect(screen.queryByText('Popular Series')).not.toBeInTheDocument();
  });

  it('resets an unavailable Trending language when the media filter changes', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Trending language', exact: true }));
    await user.click(screen.getByRole('menuitem', { name: 'Hindi' }));
    await user.click(screen.getByRole('button', { name: 'Movies', exact: true }));
    expect(screen.getByText('Popular Film')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Trending language', exact: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Trending language', exact: true }));
    expect(screen.queryByRole('menuitem', { name: 'Hindi' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'All languages' }));
    await user.click(screen.getByRole('button', { name: 'All', exact: true }));
    expect(screen.getByText('Popular Series')).toBeVisible();
  });

  it('limits languages to a legacy restored media filter even without a saved weekly selection', async () => {
    const user = userEvent.setup();
    sessionStorage.setItem('filmee:view:popular:guest:filter', JSON.stringify('tv'));
    renderPage();
    await screen.findByText('Popular Series');
    await user.click(screen.getByRole('button', { name: 'Trending language', exact: true }));
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['All languages', 'Hindi']);
  });

  it('clears stale saved languages after loading and when New releases refreshes', async () => {
    const user = userEvent.setup();
    sessionStorage.setItem('filmee:view:popular:guest:filter', JSON.stringify('new'));
    sessionStorage.setItem('filmee:view:popular:guest:languages', JSON.stringify({ new: 'ta', trending: '', upcoming: '' }));
    renderPage();
    expect(await screen.findByText('New Indian Film')).toBeVisible();
    expect(screen.getByRole('button', { name: 'New releases language', exact: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'New releases language', exact: true }));
    await user.click(screen.getByRole('menuitem', { name: 'Hindi' }));
    fetchNewReleasesMock.mockResolvedValue([newTitles[1]]);
    fireEvent.focus(window);
    expect(await screen.findByText('New Hollywood Film')).toBeVisible();
    expect(screen.getByRole('button', { name: 'New releases language', exact: true })).toBeVisible();
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem('filmee:view:popular:guest:languages')!).new).toBe(''));
  });

  it('combines language and search, keeping language options available when search has no matches', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Trending language', exact: true }));
    await user.click(screen.getByRole('menuitem', { name: 'English' }));
    await user.click(screen.getByRole('button', { name: 'Search popular titles' }));
    await user.type(screen.getByRole('searchbox'), 'Series');
    expect(screen.getByText('No matches in this chart')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Trending language: English' }));
    await user.click(screen.getByRole('menuitem', { name: 'Hindi' }));
    expect(screen.getByText('Popular Series')).toBeVisible();
  });

  it('supports keyboard language selection and Escape focus restoration', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Popular Film');
    const trigger = screen.getByRole('button', { name: 'Trending language', exact: true });
    fireEvent.focus(trigger);
    trigger.focus();
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(screen.queryByText('Popular Series')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Trending language: English' })).toHaveFocus());
    await user.keyboard('{ArrowDown}{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Trending language: English' })).toHaveFocus());
  });

  it('shows cached Upcoming titles immediately when returning from another page', () => {
    sessionStorage.setItem('filmee:view:popular:guest:filter', JSON.stringify('upcoming'));
    readUpcomingCacheMock.mockReturnValue(upcomingTitles);
    renderPage();
    expect(screen.getByText('Upcoming Film')).toBeVisible();
    expect(screen.queryByText('Loading titles…')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.popular-skeleton')).toHaveLength(0);
    expect(fetchUpcomingPopularMoviesMock).not.toHaveBeenCalled();
  });

  it('shows the empty state for a cached empty Upcoming chart', () => {
    sessionStorage.setItem('filmee:view:popular:guest:filter', JSON.stringify('upcoming'));
    readUpcomingCacheMock.mockReturnValue([]);
    renderPage();
    expect(screen.getByRole('heading', { name: 'No upcoming movies to show' })).toBeVisible();
    expect(screen.queryByText('Loading titles…')).not.toBeInTheDocument();
  });

  it("defaults a fresh visit to New releases before Trending and Upcoming, with dated movies and lazy chart loading", async () => {
    sessionStorage.clear();
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText("New Indian Film")).toBeVisible();
    expect(screen.getByText("New Hollywood Film")).toBeVisible();
    expect(screen.getByRole("group", { name: "Browse popular" }).textContent).toBe("New releasesTrendingUpcoming");
    expect(screen.getByRole("button", { name: "New releases" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Last 2 weeks")).toBeVisible();
    expect(document.querySelectorAll(`time[datetime="${recentDay}"]`)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Series", exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
    expect(fetchPopularWeekMock).not.toHaveBeenCalled();
    expect(fetchUpcomingPopularMoviesMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Trending" }));
    expect(await screen.findByText("Popular Film")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Series", exact: true }));
    await user.click(screen.getByRole("button", { name: "New releases" }));
    expect(await screen.findByText("New Indian Film")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Trending" }));
    expect(screen.getByText("Popular Series")).toBeVisible();
    expect(screen.queryByText("Popular Film")).not.toBeInTheDocument();
  });

  it("retries New releases independently, restores its tab, and opens the exact movie detail", async () => {
    sessionStorage.clear();
    const user = userEvent.setup();
    fetchNewReleasesMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(newTitles);
    const view = renderPage();
    expect(await screen.findByText("New releases could not be loaded right now.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("New Indian Film")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Trending" }));
    await screen.findByText("Popular Film");
    await user.click(screen.getByRole("button", { name: "New releases" }));
    await screen.findByText("New Indian Film");
    view.unmount();
    renderPage();
    expect(screen.getByRole("button", { name: "New releases" })).toHaveAttribute("aria-pressed", "true");
    await user.click(await screen.findByRole("button", { name: "Open New Indian Film, movie details" }));
    expect(screen.getByLabelText("Current route")).toHaveTextContent("/movie/404");
  });

  it("shows a useful empty state for a quiet release week", async () => {
    sessionStorage.clear();
    fetchNewReleasesMock.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No new releases to show")).toBeVisible();
    expect(screen.getByText(/No Indian or Hollywood movies with confirmed releases/)).toBeVisible();
  });

  it("renders the Popular chart with a visible title, numbered posters, and audience scores", async () => {
    renderPage();

    expect(await screen.findByText("Popular Film")).toBeInTheDocument();
    expect(screen.getByText("Popular Series")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Popular", level: 1 })).toBeVisible();
    expect(screen.getByLabelText("Rank 1")).toHaveTextContent('01');
    expect(screen.getByLabelText("Rank 2")).toHaveTextContent('02');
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

  it("loads Upcoming on demand, shows release dates, and keeps the existing filters cached", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Popular Film");
    expect(fetchUpcomingPopularMoviesMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Upcoming" }));
    expect(await screen.findByText("Upcoming Film")).toBeInTheDocument();
    expect(await screen.findByText("45 Interested")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upcoming" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Next 6 months")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Coming soon", level: 1 })).toBeVisible();
    expect(document.querySelector('time[datetime="2026-11-20"]')).toHaveTextContent('20 Nov 2026');
    expect(screen.queryByText("Popular Film")).not.toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Trending" }));
    expect(screen.getByText("Popular Film")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Upcoming" }));
    expect(screen.getByText("Upcoming Film")).toBeInTheDocument();
    expect(fetchUpcomingPopularMoviesMock).toHaveBeenCalledTimes(1);
    expect(fetchPopularWeekMock).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Open Upcoming Film, movie details" }));
    expect(screen.getByLabelText("Current route")).toHaveTextContent("/movie/303");
  });

  it('shows forty cards at a time while searching and filtering the full later-date catalogue', async () => {
    const user = userEvent.setup();
    const catalogue = Array.from({ length: 85 }, (_, index) => ({
      ...upcomingTitles[0], id: 1000 + index, title: `Future film ${index + 1}`, rank: index + 1,
      releaseDate: index < 80 ? '2026-11-20' : '2027-03-10',
      originalLanguage: index < 80 ? 'en' : 'ml', posterPath: index === 84 ? '' : '/upcoming.jpg',
    }));
    fetchUpcomingPopularMoviesMock.mockResolvedValue(catalogue);
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Upcoming', exact: true }));
    expect(await screen.findByText('85 titles')).toBeVisible();
    expect(screen.getAllByRole('article')).toHaveLength(40);
    await waitFor(() => expect(getMovieInterestCountsMock).toHaveBeenLastCalledWith(catalogue.slice(0, 40).map(item => String(item.id))));
    await user.click(screen.getByRole('button', { name: 'Show more upcoming movies' }));
    expect(screen.getAllByRole('article')).toHaveLength(80);
    await user.click(screen.getByRole('button', { name: 'Upcoming language', exact: true }));
    await user.click(screen.getByRole('menuitem', { name: 'Malayalam' }));
    expect(screen.getAllByRole('article')).toHaveLength(5);
    expect(screen.getByText('Future film 85')).toBeVisible();
    expect(document.querySelector('time[datetime="2027-03-10"]')).toHaveTextContent('10 Mar 2027');
    const missingArtwork = screen.getByRole('button', { name: 'Open Future film 85, movie details' });
    expect(within(missingArtwork).queryByRole('img', { hidden: true })).not.toBeInTheDocument();
    expect(fetchUpcomingPopularMoviesMock).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Upcoming language: Malayalam', exact: true }));
    await user.click(screen.getByRole('menuitem', { name: 'All languages' }));
    await user.click(screen.getByRole('button', { name: 'Search popular titles' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search popular titles' }), 'Future film 85');
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByText('Future film 85')).toBeVisible();
  });

  it('renders discovery progress without cancelling the remaining pages or reading hidden interest counts', async () => {
    const user = userEvent.setup();
    let finish!: (titles: PopularWeekTitle[]) => void;
    let progress!: (titles: PopularWeekTitle[]) => void;
    fetchUpcomingPopularMoviesMock.mockImplementationOnce((_signal, onProgress) => {
      progress = onProgress;
      return new Promise(resolve => { finish = resolve; });
    });
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Upcoming', exact: true }));
    progress(upcomingTitles);
    expect(await screen.findByText('Upcoming Film')).toBeVisible();
    const signal = fetchUpcomingPopularMoviesMock.mock.calls[0][0] as AbortSignal;
    expect(signal.aborted).toBe(false);
    expect(getMovieInterestCountsMock).not.toHaveBeenCalled();
    finish(upcomingTitles);
    expect(await screen.findByText('45 Interested')).toBeVisible();
    expect(fetchUpcomingPopularMoviesMock).toHaveBeenCalledTimes(1);
  });

  it("retries Upcoming independently of the weekly feed", async () => {
    const user = userEvent.setup();
    fetchUpcomingPopularMoviesMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(upcomingTitles);
    renderPage();
    await screen.findByText("Popular Film");
    await user.click(screen.getByRole("button", { name: "Upcoming" }));
    expect(await screen.findByText("Upcoming movies could not be loaded right now.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Upcoming Film")).toBeInTheDocument();
    expect(fetchUpcomingPopularMoviesMock).toHaveBeenCalledTimes(2);
    expect(fetchPopularWeekMock).toHaveBeenCalledTimes(1);
  });

  it("shows the upcoming empty state without hiding the existing weekly feed", async () => {
    const user = userEvent.setup();
    fetchUpcomingPopularMoviesMock.mockResolvedValue([]);
    renderPage();
    await screen.findByText("Popular Film");
    await user.click(screen.getByRole("button", { name: "Upcoming" }));
    expect(await screen.findByText("No upcoming movies to show")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Trending" }));
    await user.click(screen.getByRole("button", { name: "Movies" }));
    expect(screen.getByText("Popular Film")).toBeInTheDocument();
  });

  it("cancels an unfinished Upcoming request when switching filters and reloads on return", async () => {
    const user = userEvent.setup();
    let finishRequest!: (titles: PopularWeekTitle[]) => void;
    fetchUpcomingPopularMoviesMock.mockImplementationOnce(() => new Promise((resolve) => { finishRequest = resolve; }));
    renderPage();
    await screen.findByText("Popular Film");
    await user.click(screen.getByRole("button", { name: "Upcoming" }));
    const signal = fetchUpcomingPopularMoviesMock.mock.calls[0][0] as AbortSignal;
    expect(screen.getByRole("region")).toHaveAttribute("aria-busy", "true");
    await user.click(screen.getByRole("button", { name: "Trending" }));
    expect(signal.aborted).toBe(true);
    finishRequest(upcomingTitles);
    await user.click(screen.getByRole("button", { name: "Upcoming" }));
    expect(await screen.findByText("Upcoming Film")).toBeInTheDocument();
    expect(fetchUpcomingPopularMoviesMock).toHaveBeenCalledTimes(2);
  });

  it('restores the weekly media selection after browsing Upcoming', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Series', exact: true }));
    await user.click(screen.getByRole('button', { name: 'Upcoming' }));
    await screen.findByText('Upcoming Film');
    expect(screen.queryByRole('button', { name: 'Series', exact: true })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trending' }));
    expect(screen.getByRole('button', { name: 'Series', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Popular Series')).toBeVisible();
    expect(screen.queryByText('Popular Film')).not.toBeInTheDocument();
  });

  it('restores Upcoming, search, and the remembered weekly selection after leaving and remounting', async () => {
    const user = userEvent.setup();
    const view = renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Series', exact: true }));
    await user.click(screen.getByRole('button', { name: 'Upcoming' }));
    await screen.findByText('Upcoming Film');
    await user.click(screen.getByRole('button', { name: 'Search popular titles' }));
    await user.type(screen.getByRole('searchbox'), 'Film');
    view.unmount();
    renderPage();
    expect(screen.getByRole('button', { name: 'Upcoming' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('searchbox')).toHaveValue('Film');
    await screen.findByText('Upcoming Film');
    await user.click(screen.getByRole('button', { name: 'Close popular search' }));
    await user.click(screen.getByRole('button', { name: 'Trending' }));
    expect(screen.getByRole('button', { name: 'Series', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('Popular Series')).toBeVisible();
  });

  it('opens focused search and restores the chart and trigger focus when closed', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Popular Film');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Search popular titles' }));
    const search = screen.getByRole('searchbox');
    expect(search).toHaveFocus();
    await user.type(search, 'film');
    expect(screen.queryByText('Popular Series')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close popular search' }));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.getByText('Popular Series')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Search popular titles' })).toHaveFocus();
    expect(fetchPopularWeekMock).toHaveBeenCalledTimes(1);
  });

  it('searches the loaded chart instantly and clears without refetching', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Search popular titles' }));
    const search = screen.getByRole('searchbox', { name: 'Search popular titles' });
    await user.type(search, 'fILm');
    expect(screen.getByText('Popular Film')).toBeVisible();
    expect(screen.queryByText('Popular Series')).not.toBeInTheDocument();
    expect(screen.getByText('1 title')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(screen.getByText('Popular Series')).toBeVisible();
    expect(fetchPopularWeekMock).toHaveBeenCalledTimes(1);
  });

  it('keeps search applied across filters and offers global search when no title matches', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Search popular titles' }));
    const search = screen.getByRole('searchbox', { name: 'Search popular titles' });
    await user.type(search, 'series');
    await user.click(screen.getByRole('button', { name: 'Movies', exact: true }));
    expect(screen.getByText('No matches in this chart')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Search all FILMEE' }));
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/search?q=series');
    expect(fetchPopularWeekMock).toHaveBeenCalledTimes(1);
  });

  it('submits broader search on Enter and clears local search with Escape', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Popular Film');
    await user.click(screen.getByRole('button', { name: 'Search popular titles' }));
    const search = screen.getByRole('searchbox', { name: 'Search popular titles' });
    await user.type(search, '  Dune & films  {Enter}');
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/search?q=Dune%20%26%20films');
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(screen.getByText('Popular Film')).toBeVisible();
  });
});
