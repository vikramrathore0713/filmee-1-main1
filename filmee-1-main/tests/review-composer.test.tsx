import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ReviewComposerSurface } from "../components/ReviewComposerSurface";

const movie = {
  title: "The Last Horizon",
  year: 2026,
  poster: "poster.jpg",
  backdrop: "backdrop.jpg",
};

const verdicts = [
  { value: 1, name: "Terrible: It missed the mark." },
  { value: 2, name: "One-time watch: Worth a single sitting." },
  { value: 3, name: "Recommended: Easy to pass along." },
  { value: 4, name: "This is cinema: An unforgettable watch." },
] as const;

const createProps = () => ({
  movie,
  rating: 0,
  onRatingChange: vi.fn(),
  text: "",
  onTextChange: vi.fn(),
  isSpoiler: false,
  onSpoilerChange: vi.fn(),
  avatarSrc: "avatar.jpg",
  displayName: "Avery Stone",
  username: "avery",
});

describe("ReviewComposerSurface", () => {
  it("exposes the four verdicts as radios with the exact 1–4 rating mapping", async () => {
    const user = userEvent.setup();
    const props = createProps();
    render(<ReviewComposerSurface {...props} />);

    expect(screen.getAllByRole("radio")).toHaveLength(4);

    for (const verdict of verdicts) {
      const radio = screen.getByRole("radio", { name: verdict.name });
      expect(radio).toHaveAttribute("value", String(verdict.value));

      await user.click(radio);
      expect(props.onRatingChange).toHaveBeenLastCalledWith(verdict.value);
    }
  });

  it("supports arrow-key selection across the controlled verdict radio group", async () => {
    const user = userEvent.setup();

    function ControlledVerdicts() {
      const [rating, setRating] = React.useState(1);
      return (
        <ReviewComposerSurface
          {...createProps()}
          rating={rating}
          onRatingChange={setRating}
        />
      );
    }

    render(<ControlledVerdicts />);

    const terrible = screen.getByRole("radio", { name: verdicts[0].name });
    const oneTimeWatch = screen.getByRole("radio", { name: verdicts[1].name });
    const recommended = screen.getByRole("radio", { name: verdicts[2].name });

    terrible.focus();
    expect(terrible).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(oneTimeWatch).toBeChecked();
    expect(oneTimeWatch).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(recommended).toBeChecked();
    expect(recommended).toHaveFocus();
  });

  it("inserts a guided prompt into the controlled review text", async () => {
    const user = userEvent.setup();

    function ControlledComposer() {
      const [text, setText] = React.useState("Opening thought.");

      return (
        <ReviewComposerSurface
          {...createProps()}
          rating={3}
          text={text}
          onTextChange={setText}
        />
      );
    }

    render(<ControlledComposer />);

    const prompts = screen.getByRole("region", { name: "Review prompts" });
    await user.click(
      screen.getByRole("button", { name: "What stayed with me" }),
    );

    expect(prompts).toBeInTheDocument();
    expect((screen.getByRole("textbox", { name: "Review text" }) as HTMLTextAreaElement).value)
      .toContain("The moment I keep thinking about…");
  });

  it("reports spoiler changes through its accessible switch", async () => {
    const user = userEvent.setup();
    const props = createProps();
    render(<ReviewComposerSurface {...props} />);

    const spoilerSwitch = screen.getByRole("switch", { name: /^Contains spoilers/ });
    expect(spoilerSwitch).toHaveAttribute("aria-checked", "false");

    await user.click(spoilerSwitch);
    expect(props.onSpoilerChange).toHaveBeenCalledOnce();
    expect(props.onSpoilerChange).toHaveBeenCalledWith(true);
  });

  it("limits review text to 3000 characters", () => {
    render(<ReviewComposerSurface {...createProps()} />);

    const reviewText = screen.getByRole("textbox", { name: "Review text" });
    expect(reviewText).toHaveAttribute("maxlength", "3000");
  });

  it("disables every composer control when the surface is disabled", () => {
    const props = createProps();
    render(<ReviewComposerSurface {...props} rating={3} disabled />);

    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toBeDisabled();
    }
    expect(screen.getByRole("switch", { name: /^Contains spoilers/ })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Review text" })).toBeDisabled();

    const promptRegion = screen.getByRole("region", { name: "Review prompts" });
    for (const prompt of Array.from(promptRegion.querySelectorAll("button"))) {
      expect(prompt).toBeDisabled();
    }
  });

  it("renders page and dialog modes through their semantic content", () => {
    const props = createProps();
    const { rerender } = render(<ReviewComposerSurface {...props} mode="page" />);

    expect(screen.getByRole("region", { name: "Full review composer" })).toBeInTheDocument();
    expect(screen.getByLabelText(`Reviewing ${movie.title}`)).toBeInTheDocument();
    expect(screen.getByText("A thoughtful take")).toBeInTheDocument();

    rerender(<ReviewComposerSurface {...props} mode="dialog" />);

    expect(screen.getByRole("region", { name: "Quick review composer" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Full review composer" })).not.toBeInTheDocument();
    expect(screen.getByLabelText(`Reviewing ${movie.title}`)).toBeInTheDocument();
    expect(screen.queryByText("A thoughtful take")).not.toBeInTheDocument();
  });
});
