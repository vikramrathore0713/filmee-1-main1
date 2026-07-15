import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TweetButton } from "../components/TweetButton";

describe("mobile PWA layout", () => {
  it("keeps the composer control above the safe-area-aware navigation", () => {
    const onClick = vi.fn();
    render(<TweetButton onClick={onClick} />);

    const button = screen.getByRole("button", { name: "Create a new post" });
    expect(button.className).toContain(
      "bottom-[calc(var(--app-navigation-inset)+0.75rem)]",
    );
    expect(button.className).toContain(
      "right-[max(1rem,var(--safe-area-right))]",
    );
    expect(button.className).toContain("lg:bottom-6");
  });
});
