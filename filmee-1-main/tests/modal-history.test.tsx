import { useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Modal, ModalContent } from "../components/ui";

function NestedModalHarness() {
  const [firstOpen, setFirstOpen] = useState(false);
  const [secondOpen, setSecondOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setFirstOpen(true)}>Open first</button>
      <Modal isOpen={firstOpen} onClose={() => setFirstOpen(false)} ariaLabel="First modal">
        <ModalContent>
          <p>First modal content</p>
          <button type="button" onClick={() => setSecondOpen(true)}>Open second</button>
        </ModalContent>
      </Modal>
      <Modal isOpen={secondOpen} onClose={() => setSecondOpen(false)} ariaLabel="Second modal">
        <ModalContent>
          <p>Second modal content</p>
        </ModalContent>
      </Modal>
    </>
  );
}

function PageModeModalHarness() {
  return (
    <Modal isOpen onClose={() => undefined} manageHistory={false} ariaLabel="Page composer">
      <ModalContent><p>Page composer content</p></ModalContent>
    </Modal>
  );
}

function PendingModalHarness() {
  return (
    <Modal isOpen onClose={() => undefined} closeDisabled ariaLabel="Saving">
      <ModalContent><p>Saving content</p></ModalContent>
    </Modal>
  );
}

describe("modal history stack", () => {
  beforeEach(() => {
    window.history.replaceState({ route: "/home" }, "", "/home");
  });

  it("closes only the top modal for each Android-style Back event", async () => {
    const user = userEvent.setup();
    render(<NestedModalHarness />);

    await user.click(screen.getByRole("button", { name: "Open first" }));
    const firstModalState = window.history.state;
    expect(screen.getByText("First modal content")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open second" }));
    expect(screen.getByText("Second modal content")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-modal-layer]")).toHaveLength(2);

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: firstModalState }));
    });

    await waitFor(() => expect(screen.queryByText("Second modal content")).not.toBeInTheDocument());
    expect(screen.getByText("First modal content")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-modal-layer]")).toHaveLength(1);

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: { route: "/home" } }));
    });

    await waitFor(() => expect(screen.queryByText("First modal content")).not.toBeInTheDocument());
    expect(document.querySelectorAll("[data-modal-layer]")).toHaveLength(0);
  });

  it("does not add a same-route history entry for page-mode dialogs", () => {
    const originalState = window.history.state;

    render(<PageModeModalHarness />);

    expect(screen.getByText("Page composer content")).toBeInTheDocument();
    expect(window.history.state).toEqual(originalState);
  });

  it("restores the modal sentinel when Back is attempted during a non-dismissible save", () => {
    const originalState = window.history.state;
    render(<PendingModalHarness />);

    expect(window.history.state.__filmeeModalLayer).toBeDefined();
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: originalState }));
    });

    expect(screen.getByText("Saving content")).toBeInTheDocument();
    expect(window.history.state.__filmeeModalLayer).toBeDefined();
  });
});
