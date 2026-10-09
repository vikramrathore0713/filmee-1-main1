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

  it("keeps newer live posts when an older IndexedDB read resolves late", async () => {
    const { homeFeedStore } = await import("../utils/homeFeedStore");
    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed([], content("old", 1, Date.now()) as never, []);
    await flushIndexedDb();
    homeFeedStore.setActiveUser(null);
    const pending = homeFeedStore.hydrate("alice");
    homeFeedStore.saveFeed([], content("fresh", 1, Date.now()) as never, []);
    expect((await pending)?.dialogs[0].id).toBe("fresh-0");
    expect(homeFeedStore.getFeed().dialogs[0].id).toBe("fresh-0");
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
  it("invalidates original and repost rows across cached, paged, and navigation copies", async () => {
    const { homeFeedStore } = await import("../utils/homeFeedStore");
    const original = content("review", 1, Date.now())[0];
    const repost = { ...original, id: "someone-reposted", isRetweet: true, originalId: original.id };
    const other = { ...original, id: "unrelated" };
    const reviews = [original, repost, other] as never;
    const feed = [original, repost, other].map(payload => ({ type: 'review_real' as const, id: payload.id, payload })) as never;
    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed(feed, [], reviews);
    homeFeedStore.saveNavigationSnapshot({
      userId: "alice", feed, dialogs: [], reviews, savedAt: Date.now(),
      visibleFeedCount: 60, pagedDialogs: [], pagedReviews: reviews,
      hasMoreDialogs: false, hasMoreReviews: true,
    });
    homeFeedStore.removePost("alice", "review", original.id);
    expect(homeFeedStore.getFeed().reviews.map(post => post.id)).toEqual(["unrelated"]);
    const navigation = homeFeedStore.getNavigationSnapshot("alice")!;
    expect(navigation.feed.map(item => item.id)).toEqual(["unrelated"]);
    expect(navigation.pagedReviews.map(post => post.id)).toEqual(["unrelated"]);
    expect(navigation.visibleFeedCount).toBe(60);
    expect(navigation.hasMoreReviews).toBe(true);
    // Even a stale save cannot reintroduce a deleted row.
    homeFeedStore.saveFeed(feed, [], reviews);
    expect(homeFeedStore.getFeed().reviews.map(post => post.id)).toEqual(["unrelated"]);
    expect(homeFeedStore.getDeletedPostIds("alice").reviews.has(original.id)).toBe(true);
    expect(homeFeedStore.getDeletedPostIds("bob").reviews.size).toBe(0);
    await flushIndexedDb();
    homeFeedStore.setActiveUser("bob");
    expect((await homeFeedStore.hydrate("alice"))?.reviews.map(post => post.id)).toEqual(["unrelated"]);
  });

  it("allows a rejected deletion to be restored and retried", async () => {
    const { homeFeedStore } = await import("../utils/homeFeedStore");
    const dialogs = content("dialog", 1, Date.now()) as never;
    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed([], dialogs, []);
    homeFeedStore.removePost("alice", "dialog", "dialog-0");
    expect(homeFeedStore.getFeed().dialogs).toEqual([]);
    homeFeedStore.restorePost("alice", "dialog", "dialog-0");
    homeFeedStore.saveFeed([], dialogs, []);
    expect(homeFeedStore.getFeed().dialogs.map(post => post.id)).toEqual(["dialog-0"]);
    expect(homeFeedStore.getDeletedPostIds("alice").dialogs.size).toBe(0);
  });

  it("restores cached and paged copies after leaving Home, preserving raw cursors", async () => {
    const { homeFeedStore } = await import("../utils/homeFeedStore");
    const original = content("review", 1, Date.now())[0];
    const repost = { ...original, id: "someone-reposted", isRetweet: true, originalId: original.id };
    const reviews = [original, repost] as never;
    const feed = [original, repost].map(payload => ({ type: 'review_real' as const, id: payload.id, payload })) as never;
    const reviewCursor = { id: "orphan-raw-row", createdAt: original.createdAt };
    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed(feed, [], reviews);
    homeFeedStore.saveNavigationSnapshot({
      userId: "alice", feed, dialogs: [], reviews, savedAt: Date.now(),
      visibleFeedCount: 40, pagedDialogs: [], pagedReviews: reviews,
      hasMoreDialogs: false, hasMoreReviews: true, reviewCursor, reviewsPaged: true,
    });
    const markers = homeFeedStore.getDeletedPostIds("alice").reviews;
    homeFeedStore.removePost("alice", "review", original.id);
    expect((await homeFeedStore.hydrate("alice"))?.reviews).toEqual([]);
    const notifyReturnedHome = vi.fn();
    const unsubscribe = homeFeedStore.onPostChange(notifyReturnedHome);
    homeFeedStore.restorePost("alice", "review", original.id);
    expect(markers.has(original.id)).toBe(false);
    expect(notifyReturnedHome).toHaveBeenCalledWith(expect.objectContaining({
      userId: "alice", deleted: false, postId: original.id,
    }));
    const restored = homeFeedStore.getNavigationSnapshot("alice")!;
    expect(restored.reviews.map(post => post.id).sort()).toEqual([original.id, repost.id].sort());
    expect(restored.pagedReviews).toHaveLength(2);
    expect(restored.feed).toHaveLength(2);
    expect(restored.reviewCursor).toEqual(reviewCursor);
    expect(restored.reviewsPaged).toBe(true);
    expect(homeFeedStore.getFeed().reviews).toHaveLength(2);
    unsubscribe();
  });

  it("retains in-flight deletion markers on same-account hydration without a navigation cache", async () => {
    const { homeFeedStore } = await import("../utils/homeFeedStore");
    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed([], content("dialog", 1, Date.now()) as never, []);
    homeFeedStore.removePost("alice", "dialog", "dialog-0");
    await homeFeedStore.hydrate("alice");
    expect(homeFeedStore.getDeletedPostIds("alice").dialogs.has("dialog-0")).toBe(true);
    homeFeedStore.restorePost("alice", "dialog", "dialog-0");
    expect(homeFeedStore.getFeed().dialogs.map(post => post.id)).toEqual(["dialog-0"]);
  });

  it("ignores a delayed rollback after switching accounts", async () => {
    const { homeFeedStore } = await import("../utils/homeFeedStore");
    homeFeedStore.setActiveUser("alice");
    homeFeedStore.saveFeed([], content("alice", 1, Date.now()) as never, []);
    homeFeedStore.removePost("alice", "dialog", "alice-0");
    homeFeedStore.setActiveUser("bob");
    homeFeedStore.saveFeed([], content("bob", 1, Date.now()) as never, []);
    const listener = vi.fn();
    const unsubscribe = homeFeedStore.onPostChange(listener);
    homeFeedStore.restorePost("alice", "dialog", "alice-0");
    expect(listener).not.toHaveBeenCalled();
    expect(homeFeedStore.getFeed().dialogs.map(post => post.id)).toEqual(["bob-0"]);
    unsubscribe();
  });

});
