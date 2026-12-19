import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ComposeDialog } from "../components/ComposeDialog";
import type { Dialog } from "../types";

const { addReviewMock, fetchTMDBMock, getMeMock, getUserReviewForMovieMock, updateReviewMock, uploadImageMock, viewer } = vi.hoisted(() => ({
  addReviewMock: vi.fn(),
  fetchTMDBMock: vi.fn(),
  getMeMock: vi.fn(),
  getUserReviewForMovieMock: vi.fn(),
  updateReviewMock: vi.fn(),
  uploadImageMock: vi.fn(),
  viewer: {
    id: "viewer-1",
    displayName: "Avery Stone",
    username: "avery",
    profileImageUrl: "avery.jpg",
  },
}));

vi.mock("../mockDb", () => ({
  DEFAULT_AVATAR: "fallback-avatar.jpg",
  TMDB_BACKDROP_BASE: "https://images.example.test/w780",
  TMDB_IMAGE_BASE: "https://images.example.test/w500",
  mockDb: {
    currentUser: viewer,
    addReview: addReviewMock,
    getMe: getMeMock,
    getUserReviewForMovie: getUserReviewForMovieMock,
    updateReview: updateReviewMock,
    uploadImage: uploadImageMock,
  },
}));

vi.mock("../services/tmdbService", () => ({
  fetchTMDB: fetchTMDBMock,
}));

const editDialog = {
  id: "dialog-7",
  text: "The final act really worked for me.",
  user: "Avery Stone",
  username: "avery",
  imageUrl: null,
  videoUrl: null,
  movieTags: [],
} as unknown as Dialog;

const chooseDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Dialog" }));
  expect(screen.getByRole('button', { name: 'Add photo' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add video' })).not.toBeInTheDocument();
};

const chooseReviewMovie = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Review" }));
  await user.type(
    screen.getByRole("searchbox", { name: "Search for a movie or series to review" }),
    "Matrix",
  );
  await user.click(await screen.findByRole("button", { name: /The Matrix Movie/ }));
  expect(await screen.findByRole("region", { name: "Quick review composer" })).toBeInTheDocument();
};

describe("ComposeDialog", () => {
  beforeEach(() => {
    getMeMock.mockReset();
    getMeMock.mockResolvedValue(viewer);
    uploadImageMock.mockReset();
    addReviewMock.mockReset();
    addReviewMock.mockResolvedValue({ id: "review-1" });
    getUserReviewForMovieMock.mockReset();
    getUserReviewForMovieMock.mockResolvedValue(null);
    updateReviewMock.mockReset();
    fetchTMDBMock.mockReset();
    fetchTMDBMock.mockImplementation(async (path: string) => {
      if (path === "/search/multi") {
        return {
          results: [{
            id: 603,
            title: "The Matrix",
            media_type: "movie",
            poster_path: "/matrix.jpg",
            release_date: "1999-03-31",
          }],
        };
      }

      return {
        id: 603,
        title: "The Matrix",
        poster_path: "/matrix-large.jpg",
        backdrop_path: "/matrix-backdrop.jpg",
        release_date: "1999-03-31",
      };
    });
  });

  it("opens with the Dialog and Review bubble choice, then reveals the current Dialog UI", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(
      <ComposeDialog isOpen={false} onClose={onClose} onSubmit={vi.fn()} />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(<ComposeDialog isOpen onClose={onClose} onSubmit={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "Create a post" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Choose post type" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dialog" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review" })).toBeInTheDocument();

    await chooseDialog(user);

    expect(screen.getByRole("dialog", { name: "New dialog" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Post text" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post dialog" })).toBeDisabled();
    expect(screen.queryByRole("region", { name: "Quick review composer" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to post type" }));
    expect(screen.getByRole("group", { name: "Choose post type" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps Post disabled until text or media is present", async () => {
    const user = userEvent.setup();
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);
    await chooseDialog(user);

    const post = screen.getByRole("button", { name: "Post dialog" });
    expect(post).toBeDisabled();

    const textbox = screen.getByRole("textbox", { name: "Post text" });
    await user.type(textbox, "A quiet, beautifully framed movie.");
    expect(post).toBeEnabled();

    await user.clear(textbox);
    expect(post).toBeDisabled();
  });

  it("announces and locks the pending submission, then closes after success", async () => {
    const user = userEvent.setup();
    let resolveSubmit!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => {
      resolveSubmit = resolve;
    }));
    const onClose = vi.fn();

    render(<ComposeDialog isOpen onClose={onClose} onSubmit={onSubmit} />);
    await chooseDialog(user);
    const textbox = screen.getByRole("textbox", { name: "Post text" });
    const paragraphs = "The score is still stuck in my head.\n\nThe final scene stays with me too.";
    await user.type(textbox, paragraphs);
    await user.click(screen.getByRole("button", { name: "Post dialog" }));

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0][0]).toBe(paragraphs);
    expect(screen.getByRole("button", { name: "Posting dialog" })).toBeDisabled();
    expect(textbox.closest("form")).toHaveAttribute("aria-busy", "true");
    expect(textbox).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Back to post type" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();

    const backdrop = document.querySelector(".conversation-composer-backdrop");
    expect(backdrop).not.toBeNull();
    await user.click(backdrop!);
    expect(onClose).not.toHaveBeenCalled();

    resolveSubmit();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("uses edit-specific labels and preserves paragraph breaks when updating a draft", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <ComposeDialog
        isOpen
        onClose={vi.fn()}
        onSubmit={onSubmit}
        dialogToEdit={editDialog}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Edit dialog" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Post text" }))
      .toHaveValue("The final act really worked for me.");
    expect(screen.getByRole("button", { name: "Update dialog" })).toBeEnabled();
    const paragraphs = "The final act really worked for me.\n\nI would watch it again.";
    fireEvent.change(screen.getByRole('textbox', { name: 'Post text' }), { target: { value: paragraphs } });
    await user.click(screen.getByRole('button', { name: 'Update dialog' }));
    expect(onSubmit.mock.calls[0][0]).toBe(paragraphs);
    expect(onSubmit.mock.calls[0][1]).toBe(editDialog.id);
  });

  it("supports a media-only draft and restores the disabled state after removing it", async () => {
    const user = userEvent.setup();
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);
    await chooseDialog(user);
    const post = screen.getByRole("button", { name: "Post dialog" });
    const photoInput = document.querySelector<HTMLInputElement>('input[accept="image/*"]');
    expect(photoInput).not.toBeNull();

    const photo = new File(["poster pixels"], "cinema poster.png", { type: "image/png" });
    fireEvent.change(photoInput!, { target: { files: [photo] } });

    expect(await screen.findByRole("img", { name: "Post preview" })).toBeInTheDocument();
    expect(post).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Remove image" }));
    await waitFor(() => expect(screen.queryByRole("img", { name: "Post preview" })).not.toBeInTheDocument());
    expect(post).toBeDisabled();
  });

  it("removes an existing video preview in edit mode", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const videoDialog = {
      ...editDialog,
      text: "",
      videoUrl: "https://example.test/clip.mp4",
    } as unknown as Dialog;

    render(
      <ComposeDialog
        isOpen
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        dialogToEdit={videoDialog}
      />,
    );

    expect(screen.getByRole("button", { name: "Remove video" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update dialog" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Remove video" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove video" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Update dialog" })).toBeDisabled();
  });

  it("uses @ for the Dialog movie-tag trigger and inserts the selected title", async () => {
    const user = userEvent.setup();
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);
    await chooseDialog(user);

    const textbox = screen.getByRole("textbox", { name: "Post text" });
    await user.type(textbox, "Watching");
    await user.click(screen.getByRole("button", { name: "Tag a movie or series" }));

    await waitFor(() => {
      expect(textbox).toHaveFocus();
      expect(textbox).toHaveValue("Watching @");
    });

    await user.type(textbox, "Matrix");
    await user.click(await screen.findByRole("button", { name: /The Matrix Movie/ }));

    expect(textbox).toHaveValue("Watching The Matrix (1999) ");
    expect(screen.getByLabelText("Tagged titles")).toHaveTextContent("The Matrix (1999)");
  });

  it("finds a lower-ranked upcoming title instead of stopping at the first result page", async () => {
    fetchTMDBMock.mockImplementation(async (path: string, params: Record<string, string> = {}) => {
      if (path !== "/search/multi") return {};
      return {
        total_pages: 3,
        results: params.page === '1'
          ? [{ id: 153312, name: 'Tulsa King', media_type: 'tv', first_air_date: '2022-11-13' }]
          : params.page === '2'
            ? [{ id: 3499, title: 'King', media_type: 'movie', release_date: '2003-09-15' }]
            : [{ id: 1145110, title: 'King', media_type: 'movie', poster_path: '/king.jpg', release_date: '2026-12-24' }],
      };
    });
    const user = userEvent.setup();
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);
    await chooseDialog(user);

    const textbox = screen.getByRole("textbox", { name: "Post text" });
    await user.type(textbox, "@King");
    const upcomingKing = await screen.findByRole('button', { name: /King Movie · 2026/ });
    const resultButtons = screen.getAllByRole('button', { name: /King/ });
    expect(resultButtons[0]).toBe(upcomingKing);
    await user.click(upcomingKing);

    expect(textbox).toHaveValue('King (2026) ');
    expect(screen.getByLabelText('Tagged titles')).toHaveTextContent('King (2026)');
    expect(fetchTMDBMock.mock.calls.filter(call => call[0] === '/search/multi').map(call => call[1].page))
      .toEqual(['1', '2', '3']);
  });

  it("requires a title, verdict, and written take before a quick Review can post", async () => {
    const user = userEvent.setup();
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByRole("button", { name: "Post review" })).toBeDisabled();
    expect(screen.getByRole("searchbox", { name: "Search for a movie or series to review" }))
      .toHaveAttribute("placeholder", "Search a movie or series");

    await user.type(
      screen.getByRole("searchbox", { name: "Search for a movie or series to review" }),
      "Matrix",
    );
    await user.click(await screen.findByRole("button", { name: /The Matrix Movie/ }));

    expect(screen.getByRole("button", { name: "Post review" })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "Recommended: Easy to pass along." }));
    expect(screen.getByRole("button", { name: "Post review" })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Review text" }), "Still thrilling and beautifully precise.");
    expect(screen.getByRole("button", { name: "Post review" })).toBeEnabled();
  });

  it("posts the selected movie review payload, refreshes the feed, and closes", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onReviewPosted = vi.fn();
    render(
      <ComposeDialog
        isOpen
        onClose={onClose}
        onSubmit={vi.fn()}
        onReviewPosted={onReviewPosted}
      />,
    );
    await chooseReviewMovie(user);

    await user.click(screen.getByRole("radio", { name: "This is cinema: An unforgettable watch." }));
    await user.type(screen.getByRole("textbox", { name: "Review text" }), "Every choice still feels electric.");
    await user.click(screen.getByRole("switch", { name: /^Contains spoilers/ }));
    await user.click(screen.getByRole("button", { name: "Post review" }));

    await waitFor(() => expect(addReviewMock).toHaveBeenCalledOnce());
    expect(addReviewMock).toHaveBeenCalledWith(expect.objectContaining({
      movieId: "603",
      movieTitle: "The Matrix",
      movieYear: 1999,
      mediaType: "movie",
      rating: 4,
      text: "Every choice still feels electric.",
      isSpoiler: true,
    }), expect.objectContaining({ onQueued: expect.any(Function) }));
    expect(addReviewMock.mock.calls[0][0].moviePoster).toContain("matrix");
    await waitFor(() => expect(onReviewPosted).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('replaces a reaction with a half-star rating and saves the method in the quick review payload', async () => {
    const user = userEvent.setup();
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);
    await chooseReviewMovie(user);
    const reaction = screen.getByRole('radio', { name: 'Recommended: Easy to pass along.' });
    await user.click(reaction);
    const slider = screen.getByRole('slider', { name: 'Star rating' });
    slider.focus();
    await user.keyboard('{End}{ArrowLeft}');
    expect(reaction).not.toBeChecked();
    fireEvent.change(screen.getByRole('textbox', { name: 'Review text' }), { target: { value: 'Still electric.' } });
    await user.click(screen.getByRole('button', { name: 'Post review' }));
    await waitFor(() => expect(addReviewMock).toHaveBeenCalledWith(expect.objectContaining({ rating: 4.5, ratingMode: 'stars' }), expect.objectContaining({ onQueued: expect.any(Function) })));
  });

  it("locks the whole quick Review flow while its submission is pending", async () => {
    const user = userEvent.setup();
    let resolveReview!: () => void;
    addReviewMock.mockReturnValue(new Promise<void>((resolve) => {
      resolveReview = resolve;
    }));
    const onClose = vi.fn();
    render(<ComposeDialog isOpen onClose={onClose} onSubmit={vi.fn()} />);
    await chooseReviewMovie(user);

    await user.click(screen.getByRole("radio", { name: "Recommended: Easy to pass along." }));
    await user.type(screen.getByRole("textbox", { name: "Review text" }), "A landmark action film.");
    const form = screen.getByRole("button", { name: "Post review" }).closest("form");
    expect(form).not.toBeNull();
    act(() => {
      fireEvent.submit(form!);
      fireEvent.submit(form!);
    });

    await waitFor(() => expect(addReviewMock).toHaveBeenCalledOnce());
    expect(screen.getByRole("button", { name: "Posting review" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Back to post type" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Review text" })).toBeDisabled();
    expect(form).toHaveAttribute("aria-busy", "true");

    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    const backdrop = document.querySelector(".conversation-composer-backdrop");
    expect(backdrop).not.toBeNull();
    await user.click(backdrop!);
    expect(onClose).not.toHaveBeenCalled();

    resolveReview();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("does not render the legacy branded composer copy", () => {
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);

    expect(screen.queryByText("Filmee Dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Share with film lovers")).not.toBeInTheDocument();
    expect(screen.queryByText("Edit your post")).not.toBeInTheDocument();
  });

  it("blocks simultaneous dialog submits and preserves the writing for a failed-submit retry", async () => {
    const user = userEvent.setup();
    let rejectSubmit!: (error: Error) => void;
    const onSubmit = vi.fn()
      .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { rejectSubmit = reject; }))
      .mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<ComposeDialog isOpen onClose={onClose} onSubmit={onSubmit} />);
    await chooseDialog(user);
    const textbox = screen.getByRole('textbox', { name: 'Post text' });
    const writing = 'The opening stays with me.\n\nSo does the ending.';
    fireEvent.change(textbox, { target: { value: writing } });
    const form = textbox.closest('form')!;

    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Posting dialog' })).toBeDisabled();

    await act(async () => { rejectSubmit(new Error('Temporary connection failure')); });
    expect(textbox).toHaveValue(writing);
    expect(screen.getByRole('alert')).toHaveTextContent('Please try again');
    expect(onClose).not.toHaveBeenCalled();

    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit.mock.calls[1][0]).toBe(writing);
  });
});
