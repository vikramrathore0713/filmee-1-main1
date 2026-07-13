import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ComposeDialog } from "../components/ComposeDialog";
import type { Dialog } from "../types";

const { getMeMock, uploadImageMock, viewer } = vi.hoisted(() => ({
  getMeMock: vi.fn(),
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
  mockDb: {
    currentUser: viewer,
    getMe: getMeMock,
    uploadImage: uploadImageMock,
  },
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

describe("ComposeDialog", () => {
  beforeEach(() => {
    getMeMock.mockReset();
    getMeMock.mockResolvedValue(viewer);
    uploadImageMock.mockReset();
  });

  it("only renders while open and exposes a working cancel control", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(
      <ComposeDialog isOpen={false} onClose={onClose} onSubmit={vi.fn()} />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(<ComposeDialog isOpen onClose={onClose} onSubmit={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "New dialog" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps Post disabled until text or media is present", async () => {
    const user = userEvent.setup();
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);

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
    const textbox = screen.getByRole("textbox", { name: "Post text" });
    await user.type(textbox, "The score is still stuck in my head.");
    await user.click(screen.getByRole("button", { name: "Post dialog" }));

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Posting dialog" })).toBeDisabled();
    expect(textbox.closest("form")).toHaveAttribute("aria-busy", "true");
    expect(textbox).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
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

  it("uses edit-specific dialog and submit labels with the existing draft", () => {
    render(
      <ComposeDialog
        isOpen
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        dialogToEdit={editDialog}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Edit dialog" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Post text" }))
      .toHaveValue("The final act really worked for me.");
    expect(screen.getByRole("button", { name: "Update dialog" })).toBeEnabled();
  });

  it("supports a media-only draft and restores the disabled state after removing it", async () => {
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);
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

  it("offers an accessible movie-tagging control that inserts and focuses the tag trigger", async () => {
    const user = userEvent.setup();
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);

    const textbox = screen.getByRole("textbox", { name: "Post text" });
    await user.type(textbox, "Watching");
    await user.click(screen.getByRole("button", { name: "Tag a movie or series" }));

    await waitFor(() => {
      expect(textbox).toHaveFocus();
      expect(textbox).toHaveValue("Watching #");
    });
  });

  it("does not render the legacy branded composer copy", () => {
    render(<ComposeDialog isOpen onClose={vi.fn()} onSubmit={vi.fn()} />);

    expect(screen.queryByText("Filmee Dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Share with film lovers")).not.toBeInTheDocument();
    expect(screen.queryByText("Edit your post")).not.toBeInTheDocument();
  });
});
