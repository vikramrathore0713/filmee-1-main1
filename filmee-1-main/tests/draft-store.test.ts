import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftStore } from "../utils/draftStore";

const DAY_MS = 24 * 60 * 60 * 1000;

function signInAs(userId: string): void {
  localStorage.setItem("cachedUser", JSON.stringify({ id: userId }));
}

describe("draftStore account and expiry contract", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the same composer scope isolated between accounts", () => {
    signInAs("alice");
    draftStore.write("compose:new", { text: "Alice draft" });

    signInAs("bob");
    expect(draftStore.read("compose:new")).toBeNull();
    draftStore.write("compose:new", { text: "Bob draft" });

    signInAs("alice");
    expect(draftStore.read("compose:new")).toEqual({ text: "Alice draft" });
    signInAs("bob");
    expect(draftStore.read("compose:new")).toEqual({ text: "Bob draft" });
  });

  it("expires a draft after 24 hours and removes the expired envelope", () => {
    let now = Date.UTC(2026, 6, 13, 12);
    vi.spyOn(Date, "now").mockImplementation(() => now);
    signInAs("alice");
    draftStore.write("review:movie:42", { review: "Worth watching" });
    expect(draftStore.read("review:movie:42")).toEqual({ review: "Worth watching" });

    now += DAY_MS + 1;
    expect(draftStore.read("review:movie:42")).toBeNull();
    expect([...Array(localStorage.length)].map((_, index) => localStorage.key(index)))
      .not.toContain("filmee:draft:v1:alice:review:movie:42");
  });

  it("clears one account's drafts without deleting another account's work", () => {
    signInAs("alice");
    draftStore.write("compose:new", { text: "Alice compose" });
    draftStore.write("reply:dialog:1:root", { text: "Alice reply" });
    signInAs("bob");
    draftStore.write("compose:new", { text: "Bob compose" });

    draftStore.clearUser("alice");

    expect(draftStore.read("compose:new")).toEqual({ text: "Bob compose" });
    signInAs("alice");
    expect(draftStore.read("compose:new")).toBeNull();
    expect(draftStore.read("reply:dialog:1:root")).toBeNull();
  });
});
