import { useLayoutEffect, useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { isDocumentScrollLocked, lockDocumentScroll, Modal, ModalContent, unlockDocumentScroll } from "../components/ui";

function ModalHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open conversation</button>
      <Modal isOpen={open} onClose={() => setOpen(false)} ariaLabel="Conversation">
        <ModalContent onClose={() => setOpen(false)}>
          <p>Conversation content</p>
        </ModalContent>
      </Modal>
    </>
  );
}

function FeedShareHarness() {
  const [open, setOpen] = useState(true);
  // Feed cards unmount the entire sheet, unlike a permanently mounted dialog.
  return open ? (
    <Modal isOpen onClose={() => setOpen(false)} manageHistory={false} ariaLabel="Share review">
      <ModalContent onClose={() => setOpen(false)}>Review image</ModalContent>
    </Modal>
  ) : <p>Fifteenth post</p>;
}

function LibraryRootLock() {
  // Dialog libraries independently lock root overflow in child layout effects.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    if (previous === 'hidden') return;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = previous; };
  }, []);
  return <p>Post a dialog</p>;
}

describe("shared modal scroll behavior", () => {
  it("releases root overflow when a composer closes inside a route transition", async () => {
    const { rerender } = render(
      <Modal isOpen manageHistory={false} onClose={() => {}} ariaLabel="Composer">
        <ModalContent><LibraryRootLock /></ModalContent>
      </Modal>,
    );
    // Returning to Home acquires a route lock before the composer exits.
    act(() => lockDocumentScroll({ fixBody: false }));
    rerender(
      <Modal isOpen={false} manageHistory={false} onClose={() => {}} ariaLabel="Composer">
        <ModalContent><LibraryRootLock /></ModalContent>
      </Modal>,
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    act(() => unlockDocumentScroll());
    expect(isDocumentScrollLocked()).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.position).toBe("");
  });

  it("locks the page and restores the exact scroll position and focus", async () => {
    const user = userEvent.setup();
    Object.defineProperty(window, "scrollY", { configurable: true, value: 240 });
    const scrollTo = vi.mocked(window.scrollTo);
    scrollTo.mockClear();

    render(<ModalHarness />);
    const trigger = screen.getByRole("button", { name: "Open conversation" });
    trigger.focus();
    await user.click(trigger);

    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.top).toBe("-240px");
    expect(document.documentElement.style.overscrollBehavior).toBe("none");

    await user.click(screen.getByRole("button", { name: "Close dialog" }));

    expect(document.body.style.position).toBe("");
    expect(document.body.style.top).toBe("");
    expect(scrollTo).toHaveBeenCalledWith({ top: 240, left: 0, behavior: "auto" });
    await vi.waitFor(() => expect(trigger).toHaveFocus());
  });

  it("restores the feed position after late native dialog cleanup resets it", async () => {
    Object.defineProperty(window, "scrollY", { configurable: true, value: 6200 });
    const scrollTo = vi.mocked(window.scrollTo);
    render(<FeedShareHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(document.body.style.position).toBe("");
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 6200, left: 0, behavior: "auto" });

    // Safari/dialog teardown can run after the synchronous body unlock.
    queueMicrotask(() => window.scrollTo({ top: 0, left: 0, behavior: "auto" }));
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith({ top: 6200, left: 0, behavior: "auto" }));
  });

  it.each(["scroll", "navigation"])("does not undo new user %s after closing", async (action) => {
    Object.defineProperty(window, "scrollY", { configurable: true, value: 6200 });
    const scrollTo = vi.mocked(window.scrollTo);
    const originalUrl = window.location.href;
    const originalState = window.history.state;
    render(<FeedShareHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));

    if (action === "scroll") fireEvent.wheel(window);
    else window.history.replaceState({ key: "another-page" }, "", "/profile");
    scrollTo.mockClear();
    try {
      await act(async () => { await new Promise(resolve => window.setTimeout(resolve, 30)); });
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState(originalState, "", originalUrl);
    }
  });
});
