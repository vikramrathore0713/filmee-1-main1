import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewDetail } from "../components/ReviewDetail";
import type { Review } from "../types";

const { dbMocks, navigateMock } = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  dbMocks: {
    currentUser: {
      id: "viewer-1",
      username: "viewer",
      displayName: "Viewer",
      profileImageUrl: "viewer.jpg",
    },
    getComments: vi.fn(),
    getUserStats: vi.fn(),
    getUserByUsername: vi.fn(),
    toggleReviewLike: vi.fn(),
    toggleReviewRepost: vi.fn(),
    toggleCommentLike: vi.fn(),
    updateComment: vi.fn(),
    deleteComment: vi.fn(),
    addComment: vi.fn(),
  },
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => navigateMock,
}));

vi.mock("../mockDb", () => ({
  DEFAULT_AVATAR: "default-avatar.jpg",
  mockDb: dbMocks,
}));

const review: Review = {
  id: "review-7",
  movieId: "movie-42",
  movieTitle: "The Last Horizon",
  moviePoster: "https://images.example.test/poster.jpg",
  movieBackdrop: "https://images.example.test/backdrop.jpg",
  movieYear: 2026,
  mediaType: "movie",
  rating: 3,
  userId: "author-1",
  userDisplayName: "Avery Stone",
  userUsername: "avery",
  userAvatar: "https://images.example.test/avery.jpg",
  text: "A quiet story with a final scene that stays with you.",
  createdAt: "2026-07-12T22:56:00.000Z",
  likes: 1,
  likedBy: ["fan-1"],
  comments: 0,
  reposts: 0,
  repostedBy: [],
};

function renderDetail(overrides: Partial<Review> = {}) {
  const onClose = vi.fn();
  const result = render(
    <ReviewDetail
      isOpen
      review={{ ...review, ...overrides }}
      onClose={onClose}
    />,
  );

  return { ...result, onClose };
}

describe("ReviewDetail", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    dbMocks.getComments.mockResolvedValue([]);
    dbMocks.getUserStats.mockResolvedValue({ reviewsCount: 27 });
    dbMocks.getUserByUsername.mockResolvedValue(null);
    dbMocks.toggleReviewLike.mockResolvedValue(undefined);
    dbMocks.toggleReviewRepost.mockResolvedValue(undefined);
    dbMocks.toggleCommentLike.mockResolvedValue(undefined);
  });

  it("renders the review as a cinematic, editorial detail with honest metadata", async () => {
    renderDetail();

    const dialog = await screen.findByRole("dialog", { name: "Review" });
    expect(dialog).toBeInTheDocument();

    const headerLogo = within(dialog).getByRole("img", { name: "Filmee" });
    expect(within(dialog).getByRole("banner")).toContainElement(headerLogo);
    expect(headerLogo).toHaveAttribute("src", "/filmee-mark.svg");
    expect(headerLogo).toHaveAttribute("width", "32");
    expect(headerLogo).toHaveAttribute("height", "32");

    const artworkRegion = within(dialog).getByRole("region", {
      name: "The Last Horizon artwork",
    });
    expect(artworkRegion).toContainElement(
      within(artworkRegion).getByRole("button", {
        name: "Open The Last Horizon from poster",
      }),
    );
    expect(artworkRegion).toContainElement(
      within(artworkRegion).getByRole("button", {
        name: "View The Last Horizon details",
      }),
    );
    expect(within(artworkRegion).getByText("2026")).toBeInTheDocument();
    expect(within(artworkRegion).getByText("Recommended")).toBeInTheDocument();

    const authorControl = within(dialog).getByRole("button", {
      name: "View Avery Stone's profile",
    });
    const reviewedAt = within(dialog).getByText(/Reviewed.*Jul.*12.*2026.*6:56.*PM/i);
    expect(artworkRegion).not.toContainElement(authorControl);
    expect(artworkRegion).not.toContainElement(reviewedAt);
    expect(artworkRegion).not.toContainElement(within(dialog).getByText(review.text));
    expect(screen.queryByText("Conversation")).not.toBeInTheDocument();
    expect(screen.queryByText("FILMEE REVIEW")).not.toBeInTheDocument();
  });

  it("falls back from the backdrop to the poster and removes broken image sources", async () => {
    renderDetail();
    await screen.findByRole("dialog", { name: "Review" });

    const hero = document.querySelector<HTMLImageElement>("img[data-review-hero]");
    expect(hero).toHaveAttribute("src", review.movieBackdrop);

    fireEvent.error(hero!);
    await waitFor(() => {
      expect(document.querySelector<HTMLImageElement>("img[data-review-hero]")).toHaveAttribute(
        "src",
        review.moviePoster,
      );
    });

    const poster = screen.getByRole("img", { name: "The Last Horizon poster" });
    fireEvent.error(poster);
    await waitFor(() => {
      const remainingPoster = screen.queryByRole("img", { name: "The Last Horizon poster" });
      expect(remainingPoster).toSatisfy(
        (image: HTMLElement | null) => image === null || image.getAttribute("src") !== review.moviePoster,
      );
    });

    const authorControl = screen.getByRole("button", { name: "View Avery Stone's profile" });
    const avatar = authorControl.querySelector<HTMLImageElement>("img");
    expect(avatar).toHaveAttribute("src", review.userAvatar);
    fireEvent.error(avatar!);
    await waitFor(() => {
      const remainingAvatar = authorControl.querySelector<HTMLImageElement>("img");
      expect(remainingAvatar).toSatisfy(
        (image: HTMLElement | null) => image === null || image.getAttribute("src") !== review.userAvatar,
      );
    });
  });

  it("uses semantic controls for author and movie navigation", async () => {
    const user = userEvent.setup();
    renderDetail();

    await user.click(await screen.findByRole("button", { name: "View Avery Stone's profile" }));
    expect(navigateMock).toHaveBeenLastCalledWith("/profile/avery");

    await user.click(screen.getByRole("button", { name: "View The Last Horizon details" }));
    expect(navigateMock).toHaveBeenLastCalledWith("/movie/movie-42");
  });

  it("keeps spoiler text concealed until reveal and remembers the choice for the session", async () => {
    const user = userEvent.setup();
    renderDetail({ isSpoiler: true });

    expect(await screen.findByRole("button", { name: "Reveal spoiler review" })).toBeInTheDocument();
    expect(screen.queryByText(review.text)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reveal spoiler review" }));

    expect(await screen.findByText(review.text)).toBeInTheDocument();
    expect(sessionStorage.getItem("filmee:spoiler-revealed:review-7")).toBe("1");
  });

  it("optimistically reflects a like while the request is pending", async () => {
    const user = userEvent.setup();
    let resolveLike!: () => void;
    dbMocks.toggleReviewLike.mockImplementationOnce(
      () => new Promise<void>((resolve) => {
        resolveLike = resolve;
      }),
    );
    renderDetail();

    const likeButton = await screen.findByRole("button", { name: "Like. 1 likes" });
    await user.click(likeButton);

    expect(dbMocks.toggleReviewLike).toHaveBeenCalledWith("review-7");
    expect(screen.getByRole("button", { name: "Unlike. 2 likes" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    resolveLike();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Unlike. 2 likes" })).toHaveAttribute(
        "aria-busy",
        "false",
      ),
    );
  });
});
