import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal, ModalContent } from "../components/ui";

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

describe("shared modal scroll behavior", () => {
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
});
