import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationComposer } from "../components/ConversationComposer";
import { Modal, ModalContent } from "../components/ui";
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

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(addCommentMock).toHaveBeenCalledWith("review-1", postedComment.text, "comment-7");
    expect(onOptimisticCountChange).toHaveBeenCalledWith(1, target);
    expect(onReplyPosted).toHaveBeenCalledWith(postedComment, target);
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
    expect(screen.getByRole("textbox", { name: "Reply text" })).toHaveValue("Try again later");
    expect(screen.getByRole("textbox", { name: "Reply text" })).toHaveFocus();
  });

  it("locks duplicate submissions synchronously while preserving the pending draft", async () => {
    const user = userEvent.setup();
    let resolvePost!: (comment: Comment) => void;
    addCommentMock.mockImplementationOnce(() => new Promise<Comment>((resolve) => {
      resolvePost = resolve;
    }));
    const onClose = vi.fn();
    const onOptimisticCountChange = vi.fn();

    render(
      <ConversationComposer
        isOpen
        target={target}
        onClose={onClose}
        onOptimisticCountChange={onOptimisticCountChange}
      />,
    );

    const textbox = screen.getByRole("textbox", { name: "Reply text" });
    await user.type(textbox, "A single reply");
    const form = textbox.closest("form");
    expect(form).not.toBeNull();

    fireEvent.submit(form!);
    fireEvent.submit(form!);

    expect(addCommentMock).toHaveBeenCalledTimes(1);
    expect(onOptimisticCountChange).toHaveBeenCalledTimes(1);
    expect(form).toHaveAttribute("aria-busy", "true");
    expect(textbox).toHaveAttribute("readonly");
    expect(textbox).toHaveValue("A single reply");
    expect(screen.getByRole("button", { name: "Posting reply" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close reply composer" })).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();

    resolvePost(postedComment);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("can retry the same preserved draft after a failed post", async () => {
    const user = userEvent.setup();
    addCommentMock
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(postedComment);
    const onClose = vi.fn();
    const onOptimisticCountChange = vi.fn();

    render(
      <ConversationComposer
        isOpen
        target={target}
        onClose={onClose}
        onOptimisticCountChange={onOptimisticCountChange}
      />,
    );

    const textbox = screen.getByRole("textbox", { name: "Reply text" });
    await user.type(textbox, postedComment.text);
    await user.click(screen.getByRole("button", { name: "Reply" }));
    await screen.findByRole("alert");
    expect(textbox).toHaveValue(postedComment.text);

    await user.click(screen.getByRole("button", { name: "Reply" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(addCommentMock).toHaveBeenCalledTimes(2);
    expect(onOptimisticCountChange.mock.calls.map(([delta]) => delta)).toEqual([1, -1, 1]);
  });

  it("dismisses with X while posting and does not close again when the request settles", async () => {
    const user = userEvent.setup();
    let resolvePost!: (comment: Comment) => void;
    addCommentMock.mockImplementationOnce(() => new Promise<Comment>((resolve) => {
      resolvePost = resolve;
    }));
    const onClose = vi.fn();
    const onReplyPosted = vi.fn();

    const { rerender } = render(
      <ConversationComposer
        isOpen
        target={target}
        onClose={onClose}
        onReplyPosted={onReplyPosted}
      />,
    );

    await user.type(screen.getByRole("textbox", { name: "Reply text" }), "Post in background");
    await user.click(screen.getByRole("button", { name: "Reply" }));
    await user.click(screen.getByRole("button", { name: "Close reply composer" }));
    expect(onClose).toHaveBeenCalledOnce();

    rerender(<ConversationComposer isOpen={false} target={null} onClose={onClose} onReplyPosted={onReplyPosted} />);
    resolvePost({ ...postedComment, text: "Post in background" });

    await waitFor(() => expect(onReplyPosted).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("supports Escape and backdrop dismissal without losing a draft", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(
      <ConversationComposer isOpen target={target} onClose={onClose} />,
    );

    await user.type(screen.getByRole("textbox", { name: "Reply text" }), "Keep this thought");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());

    rerender(<ConversationComposer isOpen={false} target={null} onClose={onClose} />);
    rerender(<ConversationComposer isOpen target={target} onClose={onClose} />);
    expect(screen.getByRole("textbox", { name: "Reply text" })).toHaveValue("Keep this thought");

    const backdrop = document.querySelector(".conversation-composer-backdrop");
    expect(backdrop).not.toBeNull();
    await user.click(backdrop!);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
  });

  it("keeps a reopened composer pending and restores its failed draft for retry", async () => {
    const user = userEvent.setup();
    let rejectPost!: (error: Error) => void;
    addCommentMock.mockImplementationOnce(() => new Promise<Comment>((_resolve, reject) => {
      rejectPost = reject;
    }));
    const onClose = vi.fn();
    const onOptimisticCountChange = vi.fn();
    const { rerender } = render(
      <ConversationComposer
        isOpen
        target={target}
        onClose={onClose}
        onOptimisticCountChange={onOptimisticCountChange}
      />,
    );

    await user.type(screen.getByRole("textbox", { name: "Reply text" }), "A resilient draft");
    await user.click(screen.getByRole("button", { name: "Reply" }));
    await user.click(screen.getByRole("button", { name: "Close reply composer" }));
    rerender(<ConversationComposer isOpen={false} target={null} onClose={onClose} onOptimisticCountChange={onOptimisticCountChange} />);
    rerender(<ConversationComposer isOpen target={target} onClose={onClose} onOptimisticCountChange={onOptimisticCountChange} />);

    const reopenedTextbox = screen.getByRole("textbox", { name: "Reply text" });
    expect(reopenedTextbox).toHaveValue("A resilient draft");
    expect(reopenedTextbox).toHaveAttribute("readonly");

    rejectPost(new Error("offline"));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be posted");
    expect(reopenedTextbox).not.toHaveAttribute("readonly");
    expect(reopenedTextbox).toHaveValue("A resilient draft");
    expect(onOptimisticCountChange.mock.calls.map(([delta]) => delta)).toEqual([1, -1]);
  });

  it("does not let an older success close or overwrite a newer target", async () => {
    const user = userEvent.setup();
    let resolveFirst!: (comment: Comment) => void;
    addCommentMock.mockImplementationOnce(() => new Promise<Comment>((resolve) => {
      resolveFirst = resolve;
    }));
    const onClose = vi.fn();
    const onReplyPosted = vi.fn();
    const nextTarget: ConversationTarget = {
      ...target,
      contentId: "review-2",
      parentCommentId: undefined,
      author: { userId: "author-2", displayName: "Noah", username: "noah" },
      excerpt: "A different conversation",
    };
    const { rerender } = render(
      <ConversationComposer isOpen target={target} onClose={onClose} onReplyPosted={onReplyPosted} />,
    );

    await user.type(screen.getByRole("textbox", { name: "Reply text" }), "First conversation");
    await user.click(screen.getByRole("button", { name: "Reply" }));
    await user.click(screen.getByRole("button", { name: "Close reply composer" }));
    rerender(<ConversationComposer isOpen={false} target={null} onClose={onClose} onReplyPosted={onReplyPosted} />);
    rerender(<ConversationComposer isOpen target={nextTarget} onClose={onClose} onReplyPosted={onReplyPosted} />);

    const nextTextbox = screen.getByRole("textbox", { name: "Reply text" });
    await user.type(nextTextbox, "Second conversation draft");
    resolveFirst({ ...postedComment, text: "First conversation" });

    await waitFor(() => expect(onReplyPosted).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalledOnce();
    expect(nextTextbox).toHaveValue("Second conversation draft");
    expect(screen.getByRole("dialog", { name: "Reply to Noah" })).toBeInTheDocument();
  });

  it("fills the mobile modal parent without relying on viewport-unit height", () => {
    render(
      <ConversationComposer isOpen target={target} onClose={vi.fn()} />,
    );

    const surface = document.querySelector(".conversation-composer-surface");
    expect(surface).not.toBeNull();
    expect(surface).toHaveClass("h-full", "max-h-full", "sm:h-auto", "sm:max-w-xl");
    expect(surface?.className).not.toContain("100dvh");
    expect(surface?.closest("[data-fullscreen='true']")).toHaveClass("conversation-composer-panel", "h-full");
    expect(screen.getByRole("heading", { name: "Reply" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close reply composer" })).toBeInTheDocument();
  });

  it("closes only the reply surface when it is stacked over a detail modal", async () => {
    const user = userEvent.setup();

    function StackedReplyHarness() {
      const [detailOpen, setDetailOpen] = React.useState(true);
      const [replyTarget, setReplyTarget] = React.useState<ConversationTarget | null>(target);
      return (
        <>
          <Modal isOpen={detailOpen} onClose={() => setDetailOpen(false)} ariaLabel="Post details" fullScreen>
            <ModalContent>
              <p>Post detail content</p>
            </ModalContent>
          </Modal>
          <ConversationComposer
            isOpen={Boolean(replyTarget)}
            target={replyTarget}
            onClose={() => setReplyTarget(null)}
          />
        </>
      );
    }

    render(<StackedReplyHarness />);
    await user.type(screen.getByRole("textbox", { name: "Reply text" }), "Draft on a detail");
    await user.click(screen.getByRole("button", { name: "Close reply composer" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Reply to Ava" })).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Post details" })).toBeInTheDocument();
  });
});
