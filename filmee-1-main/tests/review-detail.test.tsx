import { clearReviewDetailCache } from '../utils/reviewDetailCache';
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewDetail } from "../components/ReviewDetail";
import type { Comment, Review } from "../types";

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
    subscribeToComments: vi.fn(() => vi.fn()),
    subscribeToConversationPost: vi.fn(() => vi.fn()),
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

const longReview = [
  "The opening is patient enough to let every silence feel intentional, and the performances make even the smallest glance carry weight.",
  "Once the mystery tightens, the film keeps finding new emotional stakes instead of relying on empty twists or noise.",
  "The photography is precise, the sound design is genuinely unsettling, and the final act earns every difficult choice made along the way.",
  "It is the rare thriller that becomes more personal as it grows more ambitious, leaving an ending that is haunting without feeling cynical.",
].join(" ");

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
    clearReviewDetailCache();
    sessionStorage.clear();
    vi.clearAllMocks();
    dbMocks.getComments.mockResolvedValue([]);
    dbMocks.getUserStats.mockResolvedValue({ reviewsCount: 27 });
    dbMocks.getUserByUsername.mockResolvedValue(null);
    dbMocks.toggleReviewLike.mockResolvedValue(undefined);
    dbMocks.toggleReviewRepost.mockResolvedValue(undefined);
    dbMocks.toggleCommentLike.mockResolvedValue(undefined);
  });

  it('shows the third nested reply live and rejects an older fetch that completes afterward', async () => {
    let finishRead!: (comments: Comment[]) => void;
    let receive!: (comments: Comment[]) => void;
    dbMocks.getComments.mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve; }));
    dbMocks.subscribeToComments.mockImplementationOnce((_id, callback) => { receive = callback; return vi.fn(); });
    renderDetail();
    await waitFor(() => expect(receive).toBeTypeOf('function'));
    const first = { id: 'raj-first', dialogId: review.id, userId: 'raj', user: 'Raj', username: 'raj283',
      text: 'It was below average for me', createdAt: '2026-10-09T12:40:00Z', likes: 0, likedBy: [] } as Comment;
    const second = { ...first, id: 'harry-second', parentId: first.id, userId: 'harry', user: 'Harry Ghai', username: 'iamharryghai',
      text: 'I will still call it better than average', createdAt: '2026-10-09T12:41:00Z' };
    const third = { ...first, id: 'raj-third', parentId: second.id, text: 'Ending was the worst for me', createdAt: '2026-10-09T12:42:00Z' };
    act(() => receive([first, second]));
    expect(await screen.findByText(second.text)).toBeVisible();
    act(() => receive([first, second, third]));
    expect(await screen.findByText(third.text)).toBeVisible();
    await act(async () => { finishRead([first, second]); });
    expect(screen.getByText(third.text)).toBeVisible();
    act(() => receive([first, second, third]));
    expect(screen.getAllByText(third.text)).toHaveLength(1);
    expect(screen.getByText('3 replies')).toBeVisible();
    act(() => receive([first, { ...second, likedBy: ['raj'], likes: 1 }, third]));
    expect(screen.getByRole('button', { name: "Like Harry Ghai's comment. 1 likes" })).toBeVisible();
    act(() => receive([first, second]));
    expect(screen.queryByText(third.text)).not.toBeInTheDocument();
  });

  it('keeps other members live likes when an acknowledged local like resolves late', async () => {
    let receive!: (comments: Comment[]) => void;
    let finish!: (result: { likes: number; likedBy: string[] }) => void;
    dbMocks.subscribeToComments.mockImplementationOnce((_id, callback) => { receive = callback; return vi.fn(); });
    dbMocks.toggleCommentLike.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const comment = { id: 'live-like', dialogId: review.id, user: 'Raj', username: 'raj283', text: 'A live comment',
      createdAt: '2026-10-09T12:40:00Z', likes: 0, likedBy: [] } as Comment;
    renderDetail();
    await waitFor(() => expect(receive).toBeTypeOf('function'));
    act(() => receive([comment]));
    fireEvent.click(await screen.findByRole('button', { name: "Like Raj's comment. 0 likes" }));
    act(() => receive([{ ...comment, likes: 2, likedBy: ['viewer-1', 'another-member'] }]));
    await act(async () => finish({ likes: 1, likedBy: ['viewer-1'] }));
    expect(screen.getByRole('button', { name: "Unlike Raj's comment. 2 likes" })).toBeVisible();
  });

  it('ignores replies that finish after a different review has opened', async () => {
    let finishOld!: (comments: Comment[]) => void;
    dbMocks.getComments.mockImplementation((id: string) => id === review.id
      ? new Promise<Comment[]>(resolve => { finishOld = resolve; })
      : Promise.resolve([]));
    const view = renderDetail();
    await waitFor(() => expect(dbMocks.getComments).toHaveBeenCalledWith(review.id));
    const next = { ...review, id: 'new-review', movieTitle: 'New Film', text: 'New review writing' };
    view.rerender(<ReviewDetail isOpen review={next} onClose={view.onClose} />);
    await screen.findByText('No replies yet');
    await act(async () => finishOld([{
      id: 'old-reply', dialogId: review.id, userId: 'old-user', user: 'Old User', username: 'olduser',
      text: 'Reply from the previous review', createdAt: review.createdAt, likes: 0,
    } as Comment]));

    expect(screen.getByText(next.text)).toBeInTheDocument();
    expect(screen.queryByText('Reply from the previous review')).not.toBeInTheDocument();
    expect(dbMocks.getUserStats).not.toHaveBeenCalledWith('olduser');
  });

  it('ignores a failed old request after closing and reopening the same review', async () => {
    let failOld!: (error: Error) => void;
    dbMocks.getComments.mockImplementationOnce(() => new Promise((_resolve, reject) => { failOld = reject; }))
      .mockResolvedValue([]);
    const view = render(<ReviewDetail isOpen review={review} onClose={vi.fn()} />);
    await waitFor(() => expect(dbMocks.getComments).toHaveBeenCalledWith(review.id));
    view.rerender(<ReviewDetail isOpen={false} review={review} onClose={vi.fn()} />);
    await act(async () => failOld(new Error('Old request failed')));
    view.rerender(<ReviewDetail isOpen review={review} onClose={vi.fn()} />);
    await screen.findByText('No replies yet');

    expect(screen.queryByText('Replies could not be loaded')).not.toBeInTheDocument();
    expect(screen.getByText('No replies yet')).toBeInTheDocument();
  });

  it('stops obsolete author enrichment when the reader moves to another review', async () => {
    let finishStats!: (stats: { reviewsCount: number }) => void;
    dbMocks.getComments.mockResolvedValueOnce([{
      id: 'old-reply', dialogId: review.id, userId: 'old-user', user: 'Old User', username: 'olduser',
      text: 'Old reply', createdAt: review.createdAt, likes: 0,
    } as Comment]).mockResolvedValue([]);
    dbMocks.getUserStats.mockImplementation((username: string) => username === 'olduser'
      ? new Promise(resolve => { finishStats = resolve; }) : Promise.resolve({ reviewsCount: 27 }));
    const view = renderDetail();
    await screen.findByText('Old reply');
    const next = { ...review, id: 'new-review', text: 'New review writing' };
    view.rerender(<ReviewDetail isOpen review={next} onClose={view.onClose} />);
    await screen.findByText('No replies yet');
    await act(async () => finishStats({ reviewsCount: 500 }));

    expect(dbMocks.getUserByUsername).toHaveBeenCalledTimes(2);
    expect(screen.getByText(next.text)).toBeInTheDocument();
    expect(screen.queryByText('Old reply')).not.toBeInTheDocument();
  });

  it('keeps replies and a revealed spoiler when the same review revalidates', async () => {
    const user = userEvent.setup();
    const original = { ...review, isSpoiler: true };
    const view = render(<ReviewDetail isOpen review={original} onClose={vi.fn()} presentation="page" />);
    await screen.findByText('No replies yet');
    await user.click(screen.getByRole('button', { name: /Reveal spoiler/ }));
    const updated = { ...original, text: 'Quietly refreshed review wording', likes: 2 };
    view.rerender(<ReviewDetail isOpen review={updated} onClose={vi.fn()} presentation="page" />);
    expect(await screen.findByText(updated.text)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reveal spoiler/ })).not.toBeInTheDocument();
    expect(dbMocks.getComments).toHaveBeenCalledTimes(1);
  });

  it("renders a stable film summary beside an editorial review surface", async () => {
    renderDetail();

    const dialog = await screen.findByRole("dialog", {
      name: "Avery Stone's review of The Last Horizon",
    });
    expect(dialog).toBeInTheDocument();

    expect(within(dialog).getByRole("banner")).toHaveTextContent("REVIEW");

    const filmSummary = within(dialog).getByRole("region", {
      name: "The Last Horizon film summary",
    });
    expect(within(filmSummary).getByRole("img", { name: "The Last Horizon poster" })).toHaveAttribute(
      "src",
      review.moviePoster,
    );
    expect(within(filmSummary).getByRole("heading", { name: "The Last Horizon" })).toBeInTheDocument();
    expect(within(filmSummary).getByText("2026")).toBeInTheDocument();
    expect(within(filmSummary).getByText("Recommended")).toBeInTheDocument();
    expect(
      within(filmSummary).getByRole("button", { name: "View The Last Horizon details" }),
    ).toBeInTheDocument();

    const readingSurface = within(dialog).getByRole("article", {
      name: "Review by Avery Stone",
    });
    expect(within(readingSurface).getByText(review.text)).toBeInTheDocument();
    expect(readingSurface.querySelector("time")).toHaveAttribute("datetime", review.createdAt);

    const authorControl = within(readingSurface).getByRole("button", {
      name: "View Avery Stone's profile",
    });
    expect(authorControl).toHaveTextContent("Avery Stone");
    expect(authorControl).toHaveTextContent("@avery");
    expect(filmSummary).not.toContainElement(authorControl);
    expect(filmSummary).not.toContainElement(within(readingSurface).getByText(review.text));
    expect(within(dialog).getByRole("heading", { name: "Replies" })).toBeInTheDocument();
    expect(readingSurface).not.toContainElement(within(dialog).getByRole("button", { name: "Like. 1 likes" }));
  });

  it("shows a long review in full on the editorial reading surface", async () => {
    renderDetail({ text: longReview });

    const dialog = await screen.findByRole("dialog", {
      name: "Avery Stone's review of The Last Horizon",
    });
    const readingSurface = within(dialog).getByRole("article", {
      name: "Review by Avery Stone",
    });
    expect(within(readingSurface).getByText(longReview)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Read full review" })).not.toBeInTheDocument();
  });

  it("keeps deep reply chains in one reading column and expands long branches", async () => {
    const comments: Comment[] = [
      { id: "root-1", dialogId: review.id, user: "Root User", username: "root", text: "Top-level thought", createdAt: "2026-07-12T23:00:00.000Z", likes: 0 },
      { id: "child-1", dialogId: review.id, parentId: "root-1", user: "Second User", username: "second", text: "A direct response", createdAt: "2026-07-12T23:01:00.000Z", likes: 0 },
      { id: "child-2", dialogId: review.id, parentId: "child-1", user: "Third User With A Very Long Display Name", username: "third_user_with_a_long_handle", text: "This response is long enough to wrap naturally without losing most of the reading width on a narrow phone.", createdAt: "2026-07-12T23:02:00.000Z", likes: 0 },
      { id: "child-3", dialogId: review.id, parentId: "child-2", user: "Fourth User", username: "fourth", text: "Fourth level", createdAt: "2026-07-12T23:03:00.000Z", likes: 0 },
      { id: "root-2", dialogId: review.id, user: "Separate User", username: "separate", text: "Unrelated top-level reply", createdAt: "2026-07-12T23:04:00.000Z", likes: 0 },
    ];
    dbMocks.getComments.mockResolvedValue(comments);

    const user = userEvent.setup();
    renderDetail({ comments: comments.length });

    expect(await screen.findByText("Top-level thought")).toBeInTheDocument();
    expect(screen.getByText("A direct response")).toBeInTheDocument();
    expect(screen.getByText(/This response is long enough/)).toBeInTheDocument();
    expect(screen.queryByText("Fourth level")).not.toBeInTheDocument();
    expect(screen.getByText("Unrelated top-level reply")).toBeInTheDocument();

    const rows = Array.from(document.querySelectorAll<HTMLElement>(".review-comment"));
    expect(rows.map((row) => row.className)).not.toEqual(expect.arrayContaining([expect.stringMatching(/ml-/)]));
    expect(document.querySelector('[data-connects-to-next="true"]')).not.toBeNull();
    expect(document.querySelectorAll(".review-thread-group")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Show 1 more reply" }));
    expect(screen.getByText("Fourth level")).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Reply by Fourth User" })).toHaveTextContent("Replying to @third_user_with_a_long_handle");
    expect(screen.getByRole("button", { name: "Hide replies" })).toHaveAttribute("aria-expanded", "true");
  });

  it("targets the actual nested parent when replying", async () => {
    const nested: Comment = {
      id: "nested-7",
      dialogId: review.id,
      parentId: "parent-2",
      user: "Nested Author",
      username: "nested",
      text: "Reply to this one",
      createdAt: "2026-07-12T23:03:00.000Z",
      likes: 0,
    };
    dbMocks.getComments.mockResolvedValue([
      { ...nested, id: "parent-2", parentId: undefined, user: "Parent Author", username: "parent", text: "Parent" },
      nested,
    ]);

    const user = userEvent.setup();
    renderDetail({ comments: 2 });
    await user.click(await screen.findByRole("button", { name: "Reply to Nested Author" }));

    const composer = await screen.findByRole("dialog", { name: "Reply to Nested Author" });
    expect(within(composer).getByText(/Replying to/)).toHaveTextContent("Replying to @nested");
    await user.type(within(composer).getByRole("textbox", { name: "Reply text" }), "Nested response");
    dbMocks.addComment.mockResolvedValue({
      ...nested,
      id: "posted-child",
      parentId: nested.id,
      text: "Nested response",
    });
    await user.click(within(composer).getByRole("button", { name: "Reply" }));

    expect(dbMocks.addComment).toHaveBeenCalledWith(review.id, "Nested response", nested.id);
  });

  it("falls back from a broken portrait poster to the backdrop and then a missing-art treatment", async () => {
    renderDetail();
    const dialog = await screen.findByRole("dialog", {
      name: "Avery Stone's review of The Last Horizon",
    });
    const filmSummary = within(dialog).getByRole("region", {
      name: "The Last Horizon film summary",
    });

    const poster = within(filmSummary).getByRole("img", { name: "The Last Horizon poster" });
    expect(poster).toHaveAttribute("src", review.moviePoster);

    fireEvent.error(poster);
    await waitFor(() => {
      expect(within(filmSummary).getByRole("img", { name: "The Last Horizon backdrop" })).toHaveAttribute(
        "src",
        review.movieBackdrop,
      );
    });

    fireEvent.error(within(filmSummary).getByRole("img", { name: "The Last Horizon backdrop" }));
    await waitFor(() => {
      expect(
        within(filmSummary).getByRole("img", { name: "The Last Horizon artwork unavailable" }),
      ).toBeInTheDocument();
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
    expect(navigateMock).toHaveBeenLastCalledWith("/movie/movie-42", { state: { titleSeed: {
      id: review.movieId, title: review.movieTitle, poster: review.moviePoster,
      backdrop: review.movieBackdrop, year: review.movieYear, media_type: 'movie',
    } } });
  });

  it("keeps spoiler text concealed until reveal and remembers the choice for the session", async () => {
    const user = userEvent.setup();
    renderDetail({ isSpoiler: true });

    const readingSurface = await screen.findByRole("article", { name: "Review by Avery Stone" });
    const revealControl = within(readingSurface).getByRole("button", { name: "Reveal spoiler review" });
    expect(screen.queryByText(review.text)).not.toBeInTheDocument();

    await user.click(revealControl);

    expect(await within(readingSurface).findByText(review.text)).toBeInTheDocument();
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

  it("accepts rapid like/unlike taps while a review save is pending", async () => {
    const finishes: (() => void)[] = [];
    dbMocks.toggleReviewLike.mockImplementation(() => new Promise<void>(resolve => finishes.push(resolve)));
    renderDetail();
    const like = await screen.findByRole('button', { name: 'Like. 1 likes' });
    for (let i = 0; i < 20; i++) {
      fireEvent.click(like);
      expect(like).toBeEnabled();
      expect(like).toHaveAttribute('aria-label', i % 2 === 0 ? 'Unlike. 2 likes' : 'Like. 1 likes');
    }
    expect(dbMocks.toggleReviewLike).toHaveBeenCalledTimes(1);
    await act(async () => finishes.shift()!());
    expect(dbMocks.toggleReviewLike).toHaveBeenCalledTimes(2);
    await act(async () => finishes.shift()!());
    expect(like).toHaveAttribute('aria-label', 'Like. 1 likes');
    expect(like).toHaveAttribute('aria-busy', 'false');
  });

  it("copies the canonical review link when native sharing is unavailable", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    renderDetail();
    await user.click(await screen.findByRole("button", { name: "Share this review" }));

    const shareDialog = await screen.findByRole("dialog", { name: "Share review" });
    expect(within(shareDialog).getByRole("region", { name: "Story share card preview" })).toBeInTheDocument();
    await user.click(within(shareDialog).getByRole("button", { name: "Copy review link" }));

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/review/review-7`);
    expect(within(shareDialog).getByRole("button", { name: "Link copied" })).toBeInTheDocument();
  });
});
