import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  auth: { authStateReady: vi.fn(), currentUser: null as any },
  fetch: vi.fn(),
}));
vi.mock("../src/firebase", () => ({ auth: mocks.auth }));
import {
  submitPredictions,
  fetchCommunityPredictions,
  discoverPredictions,
} from "../services/predictService";
const input = {
  movieId: "101",
  openingLakh: 4250,
  verdict: "HIT" as const,
  version: 0,
};
beforeEach(() => {
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.fetch.mockReset();
  mocks.auth.currentUser = {
    uid: "member",
    getIdToken: vi.fn().mockResolvedValue("token"),
  };
});
it("rejects an account switch before sending a preserved submission", async () => {
  await expect(
    submitPredictions("request-1234567890123456", [input], "other"),
  ).rejects.toThrow("account changed");
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("refreshes an expired token once and retries the same idempotent request body", async () => {
  mocks.fetch
    .mockResolvedValueOnce({ status: 401, ok: false })
    .mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({ results: [] }),
    });
  await submitPredictions("request-1234567890123456", [input], "member");
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(mocks.fetch.mock.calls[0][1].body).toBe(
    mocks.fetch.mock.calls[1][1].body,
  );
  expect(mocks.auth.currentUser.getIdToken.mock.calls).toEqual([
    [false],
    [true],
  ]);
  expect(mocks.fetch.mock.calls[1][1].cache).toBe("no-store");
});
it("never retrieves a community anonymously, but discovery stays public", async () => {
  mocks.auth.currentUser = null;
  await expect(fetchCommunityPredictions("101")).rejects.toThrow("Sign in");
  expect(mocks.fetch).not.toHaveBeenCalled();
  mocks.fetch.mockResolvedValue({
    status: 200,
    ok: true,
    json: async () => ({ movies: [] }),
  });
  await discoverPredictions();
  expect(mocks.fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
});
it("surfaces server per-movie denial without falling back to another data source", async () => {
  mocks.fetch.mockResolvedValue({
    status: 403,
    ok: false,
    json: async () => ({ error: "Submit for this movie first." }),
  });
  await expect(fetchCommunityPredictions("102")).rejects.toThrow(
    "Submit for this movie first.",
  );
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
});
