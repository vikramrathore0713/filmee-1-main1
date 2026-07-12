import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VerdictTag } from "../components/VerdictTag";

describe("VerdictTag", () => {
  it.each([
    [1, "Terrible"],
    [2, "One-time watch"],
    [3, "Recommended"],
    [4, "This is cinema"],
  ] as const)("maps rating %i to the exact published label", (rating, label) => {
    render(<VerdictTag rating={rating} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it.each(["feed", "detail"] as const)(
    "renders the %s variant as a quiet, read-only text tag",
    (variant) => {
      render(<VerdictTag rating={3} variant={variant} />);

      const tag = screen.getByText("Recommended");
      expect(tag.tagName).toBe("SPAN");
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    },
  );

  it.each([0, 5, -1, 2.5, Number.NaN])(
    "renders nothing for unsupported legacy rating %s",
    (rating) => {
      const { container } = render(<VerdictTag rating={rating} />);

      expect(container).toBeEmptyDOMElement();
    },
  );

  it("contains no image elements or named icon graphics", () => {
    const { container } = render(<VerdictTag rating={4} variant="detail" />);

    expect(container.querySelector("img, svg")).toBeNull();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("This is cinema")).toHaveTextContent(
      "This is cinema",
    );
  });
});
