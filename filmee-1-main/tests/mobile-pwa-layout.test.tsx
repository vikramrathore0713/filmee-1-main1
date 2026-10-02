import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { TweetButton } from "../components/TweetButton";
import Review from "../pages/Review";

vi.mock("../mockDb", () => ({
  DEFAULT_AVATAR: "/avatar.png",
  mockDb: {
    getMe: vi.fn().mockResolvedValue(null),
  },
}));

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

  it("keeps the movie-detail review submit control inside the standalone PWA viewport", () => {
    render(
      <MemoryRouter initialEntries={[{
        pathname: "/review",
        state: {
          movie: {
            id: "movie-1",
            title: "The Test Feature",
            year: "2026",
            poster: "/poster.jpg",
            backdrop: "/backdrop.jpg",
            media_type: "movie",
          },
        },
      }]}>
        <Routes>
          <Route path="/review" element={<Review />} />
        </Routes>
      </MemoryRouter>,
    );

    const postButton = screen.getByRole("button", { name: "Choose a verdict" });
    const header = postButton.closest("header");
    const reviewCanvas = screen.getByRole("main").parentElement;

    expect(header?.className).toContain("pt-[env(safe-area-inset-top)]");
    expect(reviewCanvas?.className).toContain("fixed");
    expect(reviewCanvas?.className).toContain("inset-x-0");
    expect(reviewCanvas).toHaveStyle({ top: "var(--visual-viewport-offset-top, 0px)", height: "var(--visual-viewport-height, 100dvh)" });
  });
});
