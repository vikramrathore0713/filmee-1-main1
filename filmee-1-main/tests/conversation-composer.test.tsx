import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationComposer } from "../components/ConversationComposer";
import type { Comment, ConversationTarget } from "../types";

const { addCommentMock } = vi.hoisted(() => ({ addCommentMock: vi.fn() }));

vi.mock("../mockDb", () => ({
  DEFAULT_AVATAR: "avatar.png",
  mockDb: {
    currentUser: { id: "viewer-1", username: "viewer", profileImageUrl: "viewer.png" },
    addComment: addCommentMock,
  },
}));

const target: ConversationTarget = {
  contentType: "review",
  contentId: "review-1",
  parentCommentId: "comment-7",
  author: { userId: "author-1", displayName: "Ava", username: "ava" },
  excerpt: "The closing shot completely changes the film.",
  createdAt: "2026-07-12T12:00:00.000Z",
};

const postedComment: Comment = {
  id: "comment-8",
  dialogId: "review-1",
  parentId: "comment-7",
  userId: "viewer-1",
  user: "Viewer",
  username: "viewer",
  text: "That is exactly how I read it.",
  createdAt: "2026-07-12T12:05:00.000Z",
  likes: 0,
};

describe("ConversationComposer", () => {
  beforeEach(() => addCommentMock.mockReset());

  it("posts a true nested reply and reconciles the optimistic count", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onReplyPosted = vi.fn();
    const onOptimisticCountChange = vi.fn();
    addCommentMock.mockResolvedValueOnce(postedComment);

    render(
      <ConversationComposer
        isOpen
        target={target}
        onClose={onClose}
        onReplyPosted={onReplyPosted}
        onOptimisticCountChange={onOptimisticCountChange}
      />,
    );

    await user.type(screen.getByRole("textbox", { name: "Reply text" }), postedComment.text);
    await user.click(screen.getByRole("button", { name: "Reply" }));

    expect(addCommentMock).toHaveBeenCalledWith("review-1", postedComment.text, "comment-7");
    expect(onOptimisticCountChange).toHaveBeenCalledWith(1, target);
    expect(onReplyPosted).toHaveBeenCalledWith(postedComment, target);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("rolls back the count and keeps the composer open on failure", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onOptimisticCountChange = vi.fn();
    addCommentMock.mockRejectedValueOnce(new Error("offline"));

    render(
      <ConversationComposer
        isOpen
        target={{ ...target, parentCommentId: undefined }}
        onClose={onClose}
        onOptimisticCountChange={onOptimisticCountChange}
      />,
    );

    await user.type(screen.getByRole("textbox", { name: "Reply text" }), "Try again later");
    await user.click(screen.getByRole("button", { name: "Reply" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("could not be posted");
    expect(onOptimisticCountChange.mock.calls.map(([delta]) => delta)).toEqual([1, -1]);
    expect(onClose).not.toHaveBeenCalled();
  });
});
