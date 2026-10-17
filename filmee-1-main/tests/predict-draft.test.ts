import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  blankPrediction,
  completePrediction,
  createPredictIntent,
  readPredictDraft,
  savePredictDraft,
  predictAuthDestination,
  cancelPredictIntent,
  confirmPredictAuthentication,
  clearPredictDraft,
  getPredictDraftSnapshot,
  updatePredictDraft,
  persistPredictDraftNow,
  predictIntentCurrent,
} from "../utils/predictDraft";
import {
  formatPrediction,
  PREDICT_CONFIG,
  releasePredictionCutoff,
  indiaInputToISO,
  validOpening,
  boundedPrediction,
} from "../utils/predict.js";
const input = {
  movieId: "101",
  openingLakh: 4250,
  verdict: "HIT" as const,
  version: 0,
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-16T12:00:00Z"));
  clearPredictDraft();
});
afterEach(() => {
  clearPredictDraft();
  vi.useRealTimers();
});
describe("precise opening-day amounts and explicit selection", () => {
  it("clamps fine adjustments at the configured bounds without losing half-crore precision", () => {
    expect(boundedPrediction(4250 + 1000)).toBe(5250);
    expect(boundedPrediction(100 - 1000)).toBe(100);
    expect(boundedPrediction(30000 + 100)).toBe(30000);
    expect(boundedPrediction(4275)).toBe(4300);
    const draft = {
      ...blankPrediction(),
      confirmed: true,
      verdict: "SUPER HIT" as const,
    };
    updatePredictDraft(
      (current) => ({ ...current, movies: { "101": draft } }),
      true,
    );
    expect(completePrediction(readPredictDraft().movies["101"])).toBe(true);
  });
  it("formats integer lakh values consistently and enforces the ₹1–300 Cr half-crore range", () => {
    expect([100, 2500, 4250, 10000, 30000].map(formatPrediction)).toEqual([
      "₹1 Cr",
      "₹25 Cr",
      "₹42.5 Cr",
      "₹100 Cr",
      "₹300 Cr",
    ]);
    expect([0, 50, 101, 30050, 42.5, NaN, Infinity].some(validOpening)).toBe(
      false,
    );
    expect([100, 150, 30000].every(validOpening)).toBe(true);
    expect(PREDICT_CONFIG.metric).toBe("opening_day_india_net");
    expect(PREDICT_CONFIG.verdictMetric).toBe("lifetime_theatrical_verdict");
  });
  it("requires an explicit opening amount and an exclusive verdict, even when the default is sensible", () => {
    const draft = blankPrediction();
    expect(completePrediction({ ...draft, verdict: "HIT" })).toBe(false);
    expect(completePrediction({ ...draft, confirmed: true })).toBe(false);
    expect(
      completePrediction({ ...draft, confirmed: true, verdict: "ATBB" }),
    ).toBe(true);
  });
  it("uses previous-day 11:59 PM India time, independently of the browser timezone", () => {
    expect(releasePredictionCutoff("2026-11-05")).toBe(
      "2026-11-04T18:29:59.999Z",
    );
    expect(releasePredictionCutoff(null)).toBeNull();
    expect(indiaInputToISO("2026-11-04T23:59")).toBe(
      "2026-11-04T18:29:00.000Z",
    );
  });
});
describe("auth-safe browser drafts", () => {
  it("keeps reauthentication intent waiting across reloads until a successful auth callback", () => {
    const intent = {
      ...createPredictIntent([input], "member"),
      awaitingAuth: true,
    };
    updatePredictDraft((draft) => ({ ...draft, intent }), true);
    expect(readPredictDraft().intent?.awaitingAuth).toBe(true);
    confirmPredictAuthentication();
    expect(readPredictDraft().intent).toMatchObject({
      id: intent.id,
      awaitingAuth: false,
      state: "pending",
    });
    confirmPredictAuthentication();
    expect(readPredictDraft().intent?.id).toBe(intent.id);
  });
  it("a successful ordinary login never creates an intent or revives a cancelled auth request", () => {
    confirmPredictAuthentication();
    expect(readPredictDraft().intent).toBeNull();
    updatePredictDraft(
      (draft) => ({
        ...draft,
        intent: { ...createPredictIntent([input], null), awaitingAuth: true },
      }),
      true,
    );
    cancelPredictIntent();
    confirmPredictAuthentication();
    expect(readPredictDraft().intent).toBeNull();
  });
  it("preserves complete and incomplete films across reloads without creating submission intent", () => {
    updatePredictDraft(
      (draft) => ({
        ...draft,
        movies: {
          "101": { ...blankPrediction(), openingLakh: 4250, confirmed: true },
          "102": { ...blankPrediction(), verdict: "HIT" },
        },
      }),
      true,
    );
    expect(readPredictDraft().movies["101"].openingLakh).toBe(4250);
    expect(readPredictDraft().movies["102"].verdict).toBe("HIT");
    expect(predictAuthDestination()).toBeNull();
  });
  it("only an explicit Submit creates a durable intent, and cancellation preserves draft values", () => {
    const intent = createPredictIntent([input], null);
    updatePredictDraft(
      (draft) => ({
        ...draft,
        movies: {
          "101": { ...blankPrediction(), confirmed: true, verdict: "HIT" },
        },
        intent,
      }),
      true,
    );
    expect(predictAuthDestination()).toBe("/box-office?tab=predictions");
    expect(readPredictDraft().intent?.id).toBe(intent.id);
    expect(persistPredictDraftNow()).toBe(true);
    cancelPredictIntent();
    expect(predictAuthDestination()).toBeNull();
    expect(getPredictDraftSnapshot().movies["101"].verdict).toBe("HIT");
  });
  it("expires submission intent after 24 hours while preserving the seven-day draft", () => {
    const intent = createPredictIntent([input], null);
    updatePredictDraft(
      (draft) => ({
        ...draft,
        intent,
        movies: { "101": { ...blankPrediction(), verdict: "HIT" } },
      }),
      true,
    );
    vi.advanceTimersByTime(24 * 3600000 + 1);
    expect(predictIntentCurrent(intent)).toBe(false);
    expect(readPredictDraft().intent).toBeNull();
    expect(readPredictDraft().movies["101"]).toBeDefined();
    vi.advanceTimersByTime(7 * 86400000);
    expect(readPredictDraft().movies).toEqual({});
  });
  it("rejects malformed, oversized, noncanonical and unsafe return drafts without redirecting externally", () => {
    const draft = readPredictDraft();
    const intent = createPredictIntent([input], null);
    savePredictDraft({
      ...draft,
      intent: { ...intent, returnTo: "//evil.example" },
    });
    expect(predictAuthDestination()).toBeNull();
    localStorage.setItem("filmee:predict:draft:v1", "{");
    expect(readPredictDraft().movies).toEqual({});
    savePredictDraft({
      ...draft,
      movies: {
        "101": null as any,
        "102": { ...blankPrediction(), openingLakh: -1 },
      },
    });
    expect(readPredictDraft().movies).toEqual({});
  });
  it("reports blocked persistence instead of losing drafts through an authentication redirect", () => {
    const set = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("quota");
      });
    updatePredictDraft(
      (draft) => ({ ...draft, intent: createPredictIntent([input], null) }),
      true,
    );
    expect(persistPredictDraftNow()).toBe(false);
    expect(getPredictDraftSnapshot().intent?.predictions).toHaveLength(1);
    set.mockRestore();
  });
});
