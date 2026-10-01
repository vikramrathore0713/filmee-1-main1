import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    await user.click(document.querySelector('img[src="backdrop.jpg"]')!);
    await user.click(screen.getByText(baseProps.content));
    fireEvent.click(screen.getByRole('article'));

    expect(onOpen).toHaveBeenCalledTimes(3);
    expect(onMovieClick).toHaveBeenCalledTimes(3);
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

  it("updates likes immediately, locks repeated taps, and accepts the server acknowledgement", async () => {
    let finishLike!: () => void;
    const onLike = vi.fn(() => new Promise<void>(resolve => { finishLike = resolve; }));
    const { rerender } = renderCard({ isLiked: false, onLike });

    const button = screen.getByRole('button', { name: 'Like. 7 likes' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveAttribute('aria-label', 'Unlike. 8 likes');
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onLike).toHaveBeenCalledOnce();

    await act(async () => finishLike());
    rerender(<MemoryRouter><GlassFeedCard {...baseProps} isLiked onLike={onLike} stats={{ ...baseProps.stats, likes: 8 }} /></MemoryRouter>);
    expect(button).toHaveTextContent('8');
    expect(button).toBeEnabled();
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
