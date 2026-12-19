import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewDialog } from "../components/ReviewDialog";
import type { Movie, Review } from "../types";
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ReviewPage from '../pages/Review';
import { draftStore } from '../utils/draftStore';

const dbMocks = vi.hoisted(() => ({
  currentUser: { id: 'user-1' },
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
    dbMocks.addReview.mockResolvedValue({ id: 'posted' });
    dbMocks.updateReview.mockResolvedValue({ id: 'review-7' });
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

    expect(await screen.findByRole("button", { name: "Choose a rating" })).toBeDisabled();

    await user.click(screen.getByRole("radio", { name: "Recommended: Easy to pass along." }));
    expect(screen.getByRole("button", { name: "Add your take" })).toBeDisabled();

    await user.type(screen.getByRole("textbox", { name: "Review text" }), "Inventive, warm, and beautifully paced.");
    expect(screen.getByRole("button", { name: "Post review" })).toBeEnabled();
  });

  it("locks submission synchronously so duplicate submits save only once", async () => {
    const user = userEvent.setup();
    dbMocks.addReview.mockReturnValue(new Promise(() => undefined));
    renderDialog();

    await screen.findByRole("button", { name: "Choose a rating" });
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

  it('closes an edited review at local enqueue and refreshes only after acknowledgement', async () => {
    const user = userEvent.setup();
    let acknowledge!: (value: Review) => void;
    dbMocks.updateReview.mockImplementation((_id, text, rating, _backdrop, _mediaType, isSpoiler, ratingMode, options) => {
      options.onQueued({ ...existingReview, text, rating, isSpoiler, ratingMode });
      return new Promise<Review>(resolve => { acknowledge = resolve; });
    });
    const { onClose, onReviewPosted } = renderDialog(existingReview);
    await user.click(await screen.findByRole('button', { name: 'Update review' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onReviewPosted).not.toHaveBeenCalled();
    acknowledge(existingReview);
    await waitFor(() => expect(onReviewPosted).toHaveBeenCalledOnce());
  });

  const renderPage = (review?: Review) => render(<MemoryRouter initialEntries={[{ pathname: '/review', state: { movie, reviewToEdit: review } }]}>
    <Routes><Route path="/review" element={<ReviewPage />} /><Route path="/home" element={<p>Home</p>} /></Routes>
  </MemoryRouter>);

  describe.each([['dialog', renderDialog], ['page', renderPage]] as const)('%s star rating persistence', (_mode, open) => {
    it('keeps edit drafts only after the content changes', async () => {
      localStorage.setItem('cachedUser', JSON.stringify({ id: 'user-1' }));
      open(existingReview);
      const editor = await screen.findByRole('textbox', { name: 'Review text' });
      expect(draftStore.read(`review-edit:${existingReview.id}`)).toBeNull();
      fireEvent.change(editor, { target: { value: 'A changed take' } });
      expect(draftStore.read(`review-edit:${existingReview.id}`)).toMatchObject({ text: 'A changed take' });
    });

    it('posts a half-star rating as the only selected method', async () => {
      const user = userEvent.setup();
      open();
      const slider = await screen.findByRole('slider', { name: 'Star rating' });
      slider.focus();
      await user.keyboard('{End}{ArrowLeft}');
      fireEvent.change(screen.getByRole('textbox', { name: 'Review text' }), { target: { value: 'Beautifully paced.' } });
      await user.click(screen.getByRole('button', { name: 'Post review' }));
      await waitFor(() => expect(dbMocks.addReview).toHaveBeenCalledWith(expect.objectContaining({ rating: 4.5, ratingMode: 'stars' }), expect.objectContaining({ onQueued: expect.any(Function) })));
    });

    it('recovers a 5-star draft without selecting the fourth Filmee reaction', async () => {
      localStorage.setItem('cachedUser', JSON.stringify({ id: 'user-1' }));
      draftStore.write(`review:movie:${movie.id}`, { rating: 5, ratingMode: 'stars', text: 'My recovered take.', isSpoiler: false });
      open();
      expect(await screen.findByRole('slider', { name: 'Star rating' })).toHaveAttribute('aria-valuenow', '5');
      expect(screen.getByRole('textbox', { name: 'Review text' })).toHaveValue('My recovered take.');
      for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
      expect(screen.getByRole('button', { name: 'Post review' })).toBeEnabled();
    });

    it('opens an existing star review and saves an explicit switch back to a reaction', async () => {
      const user = userEvent.setup();
      open({ ...existingReview, rating: 3, ratingMode: 'stars' });
      expect(await screen.findByRole('slider', { name: 'Star rating' })).toHaveAttribute('aria-valuenow', '3');
      const reaction = screen.getByRole('radio', { name: 'Recommended: Easy to pass along.' });
      expect(reaction).not.toBeChecked();
      await user.click(reaction);
      await user.click(screen.getByRole('button', { name: 'Update review' }));
      await waitFor(() => expect(dbMocks.updateReview).toHaveBeenCalledWith(existingReview.id, existingReview.text, 3,
        existingReview.movieBackdrop, 'movie', true, 'reaction', expect.objectContaining({ existingReview: expect.objectContaining({ id: existingReview.id }), onQueued: expect.any(Function) })));
    });
  });
});
