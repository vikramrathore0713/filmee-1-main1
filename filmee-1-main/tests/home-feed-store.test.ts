import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeIndexedDb, resetFakeIndexedDb } from "./helpers/fakeIndexedDb";

const DAY_MS = 24 * 60 * 60 * 1000;

async function flushIndexedDb(): Promise<void> {
  for (let pass = 0; pass < 12; pass += 1) await Promise.resolve();
}

function content(prefix: string, count: number, startTime: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index}`,
    createdAt: new Date(startTime + index * 1_000).toISOString(),
    text: `Safe item ${index}`,
    imageUrl: `https://private.example/${prefix}-${index}.jpg`,
    videoUrl: `https://private.example/${prefix}-${index}.mp4`,
    movieBackdrop: `https://private.example/${prefix}-${index}-backdrop.jpg`,
    likedBy: ["another-user"],
    repostedBy: ["another-user"],
  }));
}

describe("homeFeedStore account-scoped retention", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    resetFakeIndexedDb();
    installFakeIndexedDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deletes the unsafe legacy unscoped cache on first import", async () => {
    localStorage.setItem("filmee_feed_cache", "another account's feed");
    localStorage.setItem("filmee_feed_timestamp", "123");
    localStorage.setItem("filmee_feed_tab", "dialogs");
    localStorage.setItem("filmee_cache_version", "old");

    await import("../utils/homeFeedStore");

    expect(localStorage.getItem("filmee_feed_cache")).toBeNull();
    expect(localStorage.getItem("filmee_feed_timestamp")).toBeNull();
    expect(localStorage.getItem("filmee_feed_tab")).toBeNull();
    expect(localStorage.getItem("filmee_cache_version")).toBeNull();
    expect(localStorage.getItem("filmee_feed_cache_scope")).toBe("account-v1");
  });

  it("keeps no more than 30 sanitized items and never crosses accounts", async () => {
    let now = Date.UTC(2026, 6, 13, 12);
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const { homeFeedStore } = await import("../utils/homeFeedStore");

    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed(
      [],
      content("alice-dialog", 40, now) as never,
      content("alice-review", 40, now + 500) as never,
    );
    await flushIndexedDb();

    const aliceMemory = homeFeedStore.getFeed();
    expect(aliceMemory.dialogs.length + aliceMemory.reviews.length).toBe(30);
    for (const item of [...aliceMemory.dialogs, ...aliceMemory.reviews] as Array<Record<string, unknown>>) {
      expect(item).not.toHaveProperty("imageUrl");
      expect(item).not.toHaveProperty("videoUrl");
      expect(item).not.toHaveProperty("movieBackdrop");
    }

    expect(await homeFeedStore.hydrate("bob")).toBeNull();
    expect(homeFeedStore.hasCachedData()).toBe(false);

    now += 1_000;
    homeFeedStore.saveFeed([], content("bob-dialog", 1, now) as never, []);
    await flushIndexedDb();

    const alice = await homeFeedStore.hydrate("alice");
    expect(alice).not.toBeNull();
    expect(alice?.feed).toHaveLength(30);
    expect(alice?.feed.every((item) => item.id.startsWith("alice-"))).toBe(true);

    const bob = await homeFeedStore.hydrate("bob");
    expect(bob?.feed.map((item) => item.id)).toEqual(["bob-dialog-0"]);
  });

  it("rejects and clears content after the 24-hour boundary", async () => {
    let now = Date.UTC(2026, 6, 13, 12);
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const { homeFeedStore } = await import("../utils/homeFeedStore");

    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed([], content("alice-dialog", 1, now) as never, []);
    await flushIndexedDb();

    now += DAY_MS + 1;
    expect(await homeFeedStore.hydrate("alice")).toBeNull();
    expect(homeFeedStore.getFeed()).toMatchObject({
      feed: [],
      dialogs: [],
      reviews: [],
      savedAt: null,
    });
  });

  it("retains loaded feed pages for return navigation without expanding the offline cache or crossing accounts", async () => {
    const { homeFeedStore } = await import("../utils/homeFeedStore");
    const dialogs = content("alice-dialog", 60, Date.now()) as never;
    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed([], dialogs, []);
    homeFeedStore.saveNavigationSnapshot({
      userId: "alice", feed: [], dialogs, reviews: [], savedAt: Date.now(),
      visibleFeedCount: 60, pagedDialogs: dialogs, pagedReviews: [],
      hasMoreDialogs: true, hasMoreReviews: false,
    });
    await flushIndexedDb();

    expect(homeFeedStore.getNavigationSnapshot("alice")?.visibleFeedCount).toBe(60);
    expect((await homeFeedStore.hydrate("alice"))?.dialogs).toHaveLength(60);
    expect(homeFeedStore.getFeed().dialogs).toHaveLength(30);
    expect(homeFeedStore.getNavigationSnapshot("bob")).toBeNull();
    await homeFeedStore.hydrate("bob");
    expect(homeFeedStore.getNavigationSnapshot("alice")).toBeNull();
    expect((await homeFeedStore.hydrate("alice"))?.dialogs).toHaveLength(30);
    await homeFeedStore.clearCache("alice");
    expect(homeFeedStore.getNavigationSnapshot("alice")).toBeNull();
  });

  it("clears only the selected account record", async () => {
    const { homeFeedStore } = await import("../utils/homeFeedStore");

    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed([], content("alice-dialog", 1, Date.now()) as never, []);
    await flushIndexedDb();
    homeFeedStore.setActiveUser("bob");
    homeFeedStore.saveFeed([], content("bob-dialog", 1, Date.now()) as never, []);
    await flushIndexedDb();

    await homeFeedStore.clearCache("alice");
    expect(await homeFeedStore.hydrate("alice")).toBeNull();
    expect((await homeFeedStore.hydrate("bob"))?.feed).toHaveLength(1);
  });
});
