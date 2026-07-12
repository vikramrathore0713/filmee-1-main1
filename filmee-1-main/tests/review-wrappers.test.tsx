import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewDialog } from "../components/ReviewDialog";
import type { Movie, Review } from "../types";

const dbMocks = vi.hoisted(() => ({
  addReview: vi.fn(),
  getMe: vi.fn(),
  updateReview: vi.fn(),
}));

const fetchTMDBMock = vi.hoisted(() => vi.fn());

vi.mock("../mockDb", () => ({
  DEFAULT_AVATAR: "default-avatar.png",
  TMDB_BACKDROP_BASE: "https://images.example.test",
  mockDb: dbMocks,
}));

vi.mock("../services/tmdbService", () => ({
  fetchTMDB: fetchTMDBMock,
}));

const movie: Movie = {
  id: "movie-42",
  title: "The Last Horizon",
  year: 2026,
  poster: "poster.jpg",
  backdrop: "backdrop.jpg",
  media_type: "movie",
};

const existingReview: Review = {
  id: "review-7",
  movieId: movie.id,
  movieTitle: movie.title,
  moviePoster: movie.poster || "",
  movieBackdrop: movie.backdrop,
  movieYear: movie.year,
  mediaType: "movie",
  rating: 3,
  userId: "user-1",
  userDisplayName: "Avery Stone",
  userUsername: "avery",
  userAvatar: "avery.jpg",
  text: "A quiet story with a final scene that stays with you.",
  createdAt: "2026-07-12T12:00:00.000Z",
  likes: 0,
  likedBy: [],
  comments: 0,
  reposts: 0,
  repostedBy: [],
  isSpoiler: true,
};

const renderDialog = (review?: Review) => {
  const onClose = vi.fn();
  const onReviewPosted = vi.fn();
  render(
    <ReviewDialog
      isOpen
      movie={movie}
      existingReview={review}
      onClose={onClose}
      onReviewPosted={onReviewPosted}
    />,
  );
  return { onClose, onReviewPosted };
};

describe("review composer wrappers", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    dbMocks.getMe.mockResolvedValue({
      id: "user-1",
      displayName: "Avery Stone",
      username: "avery",
      profileImageUrl: "avery.jpg",
    });
  });

  it("hydrates every editable field from an existing review", async () => {
    renderDialog(existingReview);

    expect(await screen.findByRole("dialog", { name: "Refine your review" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Recommended: Easy to pass along." })).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Review text" })).toHaveValue(existingReview.text);
    expect(screen.getByRole("switch", { name: /^Contains spoilers/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Update review" })).toBeEnabled();
  });

  it("progresses submit readiness from verdict to written take", async () => {
    const user = userEvent.setup();
    renderDialog();

    expect(await screen.findByRole("button", { name: "Choose a verdict" })).toBeDisabled();

    await user.click(screen.getByRole("radio", { name: "Recommended: Easy to pass along." }));
    expect(screen.getByRole("button", { name: "Add your take" })).toBeDisabled();

    await user.type(screen.getByRole("textbox", { name: "Review text" }), "Inventive, warm, and beautifully paced.");
    expect(screen.getByRole("button", { name: "Post review" })).toBeEnabled();
  });

  it("locks submission synchronously so duplicate submits save only once", async () => {
    const user = userEvent.setup();
    dbMocks.addReview.mockReturnValue(new Promise(() => undefined));
    renderDialog();

    await screen.findByRole("button", { name: "Choose a verdict" });
    await user.click(screen.getByRole("radio", { name: "Recommended: Easy to pass along." }));
    await user.type(screen.getByRole("textbox", { name: "Review text" }), "A memorable final act.");

    const submitButton = screen.getByRole("button", { name: "Post review" });
    const form = submitButton.closest("form");
    expect(form).not.toBeNull();

    fireEvent.submit(form!);
    fireEvent.submit(form!);

    await waitFor(() => expect(dbMocks.addReview).toHaveBeenCalledOnce());
    expect(screen.getByRole("button", { name: /Posting/ })).toBeDisabled();
  });
});
