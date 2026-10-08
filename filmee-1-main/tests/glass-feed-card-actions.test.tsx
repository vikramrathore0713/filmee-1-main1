import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GlassFeedCard } from "../components/GlassFeedCard";

vi.mock("../mockDb", () => ({
  mockDb: {
    createReport: vi.fn(),
  },
}));

vi.mock("../components/ReviewShareSheet", () => ({
  ReviewShareSheet: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) =>
    isOpen ? (
      <div role="dialog" aria-label="Share review">
        <button type="button" onClick={onClose}>Close share options</button>
      </div>
    ) : null,
}));

type GlassFeedCardProps = React.ComponentProps<typeof GlassFeedCard>;

const baseProps: GlassFeedCardProps = {
  id: "review-42",
  user: {
    name: "Avery Stone",
    username: "avery",
    avatar: "avery.jpg",
  },
  content: "The ending changes everything that came before it.",
  timestamp: "2m",
  stats: {
    likes: 7,
    retweets: 4,
    comments: 2,
  },
  movie: {
    title: "The Last Horizon",
    year: 2026,
    rating: 3,
    poster: "poster.jpg",
    backdrop: "backdrop.jpg",
  },
};

const renderCard = (props: Partial<GlassFeedCardProps> = {}) =>
  render(
    <MemoryRouter>
      <GlassFeedCard {...baseProps} {...props} />
    </MemoryRouter>,
  );

it.each(['default', 'home'] as const)('does not open the %s post when a disabled repost is tapped during Undo', async variant => {
  let finishUndo!: () => void;
  const onRetweet = vi.fn(() => new Promise<void>(resolve => { finishUndo = resolve; }));
  const onOpen = vi.fn();
  const user = userEvent.setup();
  renderCard({ variant, isRetweeted: true, onRetweet, onClick: onOpen });
  await user.click(screen.getByRole('button', { name: 'Remove repost. 4 reposts' }));
  await user.click(screen.getByRole('menuitem', { name: 'Undo repost' }));
  const pending = screen.getByRole('button', { name: 'Repost. 3 reposts' });
  expect(pending).toBeDisabled();
  // Chromium can bubble a click from a disabled native button to its article.
  fireEvent.click(pending);
  expect(onOpen).not.toHaveBeenCalled();
  expect(onRetweet).toHaveBeenCalledExactlyOnceWith(false);
  await act(async () => finishUndo());
});

describe('Home double-tap liking', () => {
  it('likes once without opening the film, even during a pending request', async () => {
    let finishLike!: () => void;
    const onLike = vi.fn(() => new Promise<void>(resolve => { finishLike = resolve; }));
    const onMovieClick = vi.fn();
    renderCard({ variant: 'home', onLike, onMovieClick });
    const art = screen.getByRole('button', { name: `Open ${baseProps.movie?.title}` });
    const doubleTap = () => {
      fireEvent.click(art, { detail: 1, clientX: 100, clientY: 100 });
      fireEvent.click(art, { detail: 2, clientX: 100, clientY: 100 });
    };
    doubleTap();
    expect(screen.getByRole('button', { name: 'Unlike. 8 likes' })).toHaveAttribute('aria-pressed', 'true');
    doubleTap();
    expect(onLike).toHaveBeenCalledTimes(1);
    await act(async () => finishLike());
    doubleTap();
    expect(onLike).toHaveBeenCalledTimes(1);
    expect(onMovieClick).not.toHaveBeenCalled();
  });

  it('rolls back a failed double-tap like', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onLike = vi.fn().mockRejectedValue(new Error('offline'));
    renderCard({ variant: 'home', onLike });
    const art = screen.getByRole('button', { name: `Open ${baseProps.movie?.title}` });
    fireEvent.click(art, { detail: 1 });
    fireEvent.click(art, { detail: 2 });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Like. 7 likes' })).toHaveAttribute('aria-pressed', 'false'));
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't update like");
  });

  it('opens a review once after an intentional single tap', async () => {
    const onOpen = vi.fn();
    renderCard({ variant: 'home', onLike: vi.fn(), onClick: onOpen });
    fireEvent.click(screen.getByText(baseProps.content), { detail: 1 });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('cancels queued dialog navigation when an explicit action is tapped', async () => {
    const onOpen = vi.fn();
    const onComment = vi.fn();
    renderCard({ variant: 'home', movie: undefined, onLike: vi.fn(), onClick: onOpen, onComment });
    fireEvent.click(screen.getByText(baseProps.content), { detail: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Reply. 2 replies' }));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 750)); });
    expect(onComment).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('clears queued navigation when the post unmounts', async () => {
    const onOpen = vi.fn();
    const { unmount } = renderCard({ variant: 'home', movie: undefined, onLike: vi.fn(), onClick: onOpen });
    fireEvent.click(screen.getByText(baseProps.content), { detail: 1 });
    unmount();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 750)); });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('treats a relaxed double tap on the profile as a like without opening the profile', async () => {
    const onLike = vi.fn();
    const onUserClick = vi.fn();
    renderCard({ variant: 'home', onLike, onUserClick });
    const profile = screen.getByRole('button', { name: `View ${baseProps.user.name}'s profile` });
    fireEvent.click(profile, { detail: 1, clientX: 40, clientY: 80 });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 320)); });
    fireEvent.click(profile, { detail: 2, clientX: 46, clientY: 84 });
    expect(onLike).toHaveBeenCalledTimes(1);
    expect(onUserClick).not.toHaveBeenCalled();
  });

  it('still opens the profile once after an intentional single tap', async () => {
    const onUserClick = vi.fn();
    renderCard({ variant: 'home', onLike: vi.fn(), onUserClick });
    const profileDetails = screen.getAllByRole('button').find(button => button.textContent?.includes('@avery'))!;
    fireEvent.click(profileDetails, { detail: 1 });
    expect(onUserClick).not.toHaveBeenCalled();
    await waitFor(() => expect(onUserClick).toHaveBeenCalledTimes(1));
  });

  it('holds dialog navigation when the second finger lands near the timing boundary', async () => {
    vi.useFakeTimers();
    try {
      const onLike = vi.fn();
      const onOpen = vi.fn();
      renderCard({ variant: 'home', movie: undefined, onLike, onClick: onOpen });
      const opinion = screen.getByText(baseProps.content);
      fireEvent.click(opinion, { detail: 1, clientX: 120, clientY: 160 });
      await act(async () => { await vi.advanceTimersByTimeAsync(620); });
      fireEvent(opinion, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 124, clientY: 164 }));
      await act(async () => { await vi.advanceTimersByTimeAsync(80); });
      fireEvent.click(opinion, { detail: 1, clientX: 124, clientY: 164 });
      expect(onLike).toHaveBeenCalledTimes(1);
      expect(onOpen).not.toHaveBeenCalled();
    } finally {
      cleanup();
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });
});

describe("GlassFeedCard spoiler and action behavior", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("seals a spoiler review with clear copy and reveals it without opening the post", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderCard({ isSpoiler: true, onClick: onOpen });

    const revealButton = screen.getByRole("button", {
      name: "Reveal spoiler in this review",
    });
    expect(revealButton).toHaveTextContent("Review contains spoilers");
    expect(revealButton).toHaveTextContent("Tap to reveal");
    expect(
      screen.queryByRole("button", { name: `Open ${baseProps.movie?.title}` }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(baseProps.content).closest('[aria-hidden="true"]')).toBeInTheDocument();

    await user.click(revealButton);

    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: "Reveal spoiler in this review" }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText(baseProps.content)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Open ${baseProps.movie?.title}` }),
    ).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("opens the movie from the entire context and the discussion from the opinion or empty post area", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onMovieClick = vi.fn();
    renderCard({ onClick: onOpen, onMovieClick });

    await user.click(
      screen.getByRole("button", { name: `Open ${baseProps.movie?.title}` }),
    );

    expect(onMovieClick).toHaveBeenCalledOnce();
    expect(onOpen).not.toHaveBeenCalled();

    await user.click(screen.getByRole("heading", { name: baseProps.movie?.title }));
    await user.click(screen.getByText("Recommended"));
    await user.click(document.querySelector('img[src="poster.jpg"]')!);
    await user.click(screen.getByText(baseProps.content));
    fireEvent.click(screen.getByRole('article'));

    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onMovieClick).toHaveBeenCalledTimes(4);
  });

  it("keeps prediction reveal language distinct from a regular spoiler", async () => {
    const user = userEvent.setup();
    renderCard({
      movie: undefined,
      isSpoiler: true,
      isPrediction: true,
      predictionMovie: {
        id: "movie-99",
        title: "Neon Harbor",
        poster: "neon-harbor.jpg",
      },
    });

    expect(screen.getByText(/Prediction for/)).toHaveTextContent(
      "Prediction for Neon Harbor",
    );
    expect(
      screen.queryByText("Review contains spoilers"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reveal prediction" }));

    expect(
      screen.queryByRole("button", { name: "Reveal prediction" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Revealed")).toBeInTheDocument();
    expect(screen.getByText(baseProps.content)).toBeInTheDocument();
  });

  it("invokes reply, repost, and like handlers with accessible state and counts", async () => {
    const user = userEvent.setup();
    const onComment = vi.fn();
    const onRetweet = vi.fn();
    const onLike = vi.fn();
    const onOpen = vi.fn();
    renderCard({
      isLiked: true,
      isRetweeted: false,
      onComment,
      onRetweet,
      onLike,
      onClick: onOpen,
    });

    const replyButton = screen.getByRole("button", {
      name: "Reply. 2 replies",
    });
    const repostButton = screen.getByRole("button", {
      name: "Repost. 4 reposts",
    });
    const likeButton = screen.getByRole("button", {
      name: "Unlike. 7 likes",
    });

    expect(replyButton).toHaveTextContent("2");
    expect(repostButton).toHaveTextContent("4");
    expect(repostButton).toHaveAttribute("aria-pressed", "false");
    expect(likeButton).toHaveTextContent("7");
    expect(likeButton).toHaveAttribute("aria-pressed", "true");

    await user.click(replyButton);
    await user.click(repostButton);
    await user.click(likeButton);

    expect(onComment).toHaveBeenCalledOnce();
    expect(onRetweet).not.toHaveBeenCalled();
    expect(screen.getByRole("menu", { name: "Repost options" })).toBeInTheDocument();

    await user.click(screen.getByRole("menuitem", { name: "Repost" }));

    await waitFor(() => expect(onRetweet).toHaveBeenCalledWith(true));
    expect(repostButton).toHaveTextContent("5");
    expect(repostButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("You reposted")).toBeInTheDocument();
    expect(onLike).toHaveBeenCalledOnce();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("offers the card exporter only for reviews and opens it without opening the post", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const { rerender } = renderCard({ onClick: onOpen });

    expect(screen.queryByRole("button", { name: "Share review card" })).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <GlassFeedCard
          {...baseProps}
          onClick={onOpen}
          shareReview={{
            id: "review-42",
            movieId: "movie-42",
            movieTitle: "The Last Horizon",
            moviePoster: "poster.jpg",
            movieBackdrop: "backdrop.jpg",
            movieYear: 2026,
            rating: 3,
            userId: "user-42",
            userDisplayName: "Avery Stone",
            userUsername: "avery",
            userAvatar: "avery.jpg",
            text: baseProps.content,
            createdAt: "2026-09-25T12:00:00.000Z",
            likes: 7,
            likedBy: [],
            comments: 2,
            reposts: 4,
            repostedBy: [],
          }}
        />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "Share review card" }));

    expect(screen.getByRole("dialog", { name: "Share review" })).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("rolls an optimistic repost back when persistence fails", async () => {
    const user = userEvent.setup();
    const onRetweet = vi.fn().mockRejectedValue(new Error("offline"));
    renderCard({ isRetweeted: false, onRetweet });

    const repostButton = screen.getByRole("button", { name: "Repost. 4 reposts" });
    await user.click(repostButton);
    await user.click(screen.getByRole("menuitem", { name: "Repost" }));

    await waitFor(() => {
      expect(repostButton).toHaveTextContent("4");
      expect(repostButton).toHaveAttribute("aria-pressed", "false");
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't update repost");
      expect(screen.queryByText("You reposted")).not.toBeInTheDocument();
    });
  });

  it("shows viewer attribution for an existing repost and restores wrapper attribution on undo", async () => {
    const user = userEvent.setup();
    const onRetweet = vi.fn();
    renderCard({
      isRetweet: true,
      retweetedBy: "Tess",
      isRetweeted: true,
      onRetweet,
    });

    expect(screen.getByText("You reposted")).toBeInTheDocument();
    expect(screen.queryByText("Tess reposted")).not.toBeInTheDocument();

    const repostButton = screen.getByRole("button", { name: "Remove repost. 4 reposts" });
    await user.click(repostButton);
    await user.click(screen.getByRole("menuitem", { name: "Undo repost" }));

    await waitFor(() => expect(onRetweet).toHaveBeenCalledWith(false));
    expect(screen.getByText("Tess reposted")).toBeInTheDocument();
    expect(screen.queryByText("You reposted")).not.toBeInTheDocument();
  });

  it("offers undo for an existing repost and sends an explicit desired state", async () => {
    const user = userEvent.setup();
    const onRetweet = vi.fn();
    renderCard({ isRetweeted: true, onRetweet });

    const repostButton = screen.getByRole("button", { name: "Remove repost. 4 reposts" });
    await user.click(repostButton);
    await user.click(screen.getByRole("menuitem", { name: "Undo repost" }));

    await waitFor(() => expect(onRetweet).toHaveBeenCalledWith(false));
    expect(repostButton).toHaveTextContent("3");
    expect(repostButton).toHaveAttribute("aria-pressed", "false");
  });

  it("disables unavailable actions while preserving their accessible state", () => {
    renderCard({
      stats: { likes: 0, retweets: 0, comments: 0 },
      isLiked: false,
      isRetweeted: false,
    });

    expect(
      screen.getByRole("button", { name: "Reply. 0 replies" }),
    ).toBeDisabled();

    const repostButton = screen.getByRole("button", {
      name: "Repost. 0 reposts",
    });
    expect(repostButton).toBeDisabled();
    expect(repostButton).toHaveAttribute("aria-pressed", "false");

    const likeButton = screen.getByRole("button", { name: "Like. 0 likes" });
    expect(likeButton).toBeDisabled();
    expect(likeButton).toHaveAttribute("aria-pressed", "false");
    expect(likeButton).not.toHaveTextContent('0');
    expect(repostButton).not.toHaveTextContent('0');
  });

  it.each(['default', 'home'] as const)("accepts rapid alternating taps on the %s card and saves their final state", async variant => {
    const finishes: (() => void)[] = [];
    const onLike = vi.fn(() => new Promise<void>(resolve => finishes.push(resolve)));
    const onOpen = vi.fn();
    renderCard({ variant, isLiked: false, onLike, onClick: onOpen });
    const button = screen.getByRole('button', { name: 'Like. 7 likes' });
    for (let i = 0; i < 50; i++) {
      fireEvent.click(button);
      expect(button).toBeEnabled();
      expect(button).toHaveAttribute('aria-pressed', String(i % 2 === 0));
      expect(button).toHaveAttribute('aria-label', i % 2 === 0 ? 'Unlike. 8 likes' : 'Like. 7 likes');
    }
    expect(onLike).toHaveBeenCalledTimes(1);
    await act(async () => finishes.shift()!());
    expect(onLike).toHaveBeenCalledTimes(2);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    // More taps during the queued unlike are still accepted.
    fireEvent.click(button);
    await act(async () => finishes.shift()!());
    expect(onLike).toHaveBeenCalledTimes(3);
    await act(async () => finishes.shift()!());
    expect(button).toHaveAttribute('aria-label', 'Unlike. 8 likes');
    expect(button).toHaveAttribute('aria-busy', 'false');
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("rolls back a failed like and announces the error", async () => {
    renderCard({ isLiked: false, onLike: vi.fn().mockRejectedValue(new Error('offline')) });
    const button = screen.getByRole('button', { name: 'Like. 7 likes' });
    fireEvent.click(button);
    expect(button).toHaveTextContent('8');
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'false'));
    expect(button).toHaveTextContent('7');
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't update like");
  });

  it("makes the metadata and avatar part of the profile tap area", async () => {
    const user = userEvent.setup();
    const onUserClick = vi.fn();
    const onClick = vi.fn();
    renderCard({ onUserClick, onClick });
    await user.click(screen.getByText('@avery'));
    await user.click(screen.getByRole('button', { name: "View Avery Stone's profile" }));
    expect(onUserClick).toHaveBeenCalledTimes(2);
    expect(onClick).not.toHaveBeenCalled();
  });
});
