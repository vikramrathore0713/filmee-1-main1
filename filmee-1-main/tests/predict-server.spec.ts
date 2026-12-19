import { describe, it, expect, vi } from "vitest";
import { createPredictService } from "../server/predict/service.js";
import { createPredictHandler } from "../server/predict/handler.js";
import {
  predictTopFive,
  challengeState,
  PREDICT_CONFIG,
} from "../utils/predict.js";
import { predictStore } from "./helpers/predictStore";
const at = "2026-10-16T15:00:00.000Z";
const movie = (id: number) => ({
  movieId: String(id),
  eventId: "ET" + String(id).padStart(8, "0"),
  title: `Verified film ${id}`,
  releaseDate: "2026-11-05",
  posterPath: null,
  upcoming: true,
  totalInterested: id * 100,
  dailyGain: 1000 - id,
  weeklyGain: 5000,
  observedAt: at,
});
const movies = Array.from({ length: 8 }, (_, index) => movie(index + 101));
const profile = (name = "member") => ({
  username: name,
  displayName: "Public name",
  profileImageUrl: "/avatar.jpg",
  isProfileSetup: true,
  email: "private@example.com",
  phone: "private-phone",
});
const challenge = (id = "101") => ({
  movieId: id,
  eventId: movies.find((movie) => movie.movieId === id)!.eventId,
  movie: movies.find((movie) => movie.movieId === id),
  releaseDateSnapshot: "2026-11-05",
  status: "open",
  opensAt: "2026-10-01T00:00:00.000Z",
  deadlineAt: "2026-11-04T17:00:00.000Z",
  firstShowAt: "2026-11-04T18:30:00.000Z",
  revision: 1,
});
const account = { uid: "member", profile: profile() };
function setup() {
  const seed: any = {
    "users/member": profile(),
    "users/admin": { ...profile("admin"), isAdmin: true },
  };
  for (const row of movies)
    seed["predict_challenges/" + row.movieId] = challenge(row.movieId);
  const store = predictStore(seed);
  let time = new Date(at),
    pool = {
      movies: structuredClone(movies),
      status: "available",
      sourceUpdatedAt: at,
    };
  const verify = vi.fn(async (token: string) => {
    if (token !== "valid")
      throw Object.assign(Error("bad token"), { code: "auth/argument-error" });
    return { uid: "member", email_verified: true };
  });
  const service = createPredictService({
    db: store.db,
    catalogue: async () => pool,
    clock: () => time,
    verify,
  });
  return {
    ...store,
    service,
    verify,
    setTime: (value: string) => {
      time = new Date(value);
    },
    setPool: (value: any) => {
      pool = value;
    },
  };
}
const input = (
  id = "101",
  openingLakh = 6500,
  verdict = "BLOCKBUSTER",
  version = 0,
) => ({ movieId: id, openingLakh, verdict, version });
const batch = (
  predictions = [input()],
  requestId = "request-00000000000000001",
) => ({ action: "submit", requestId, predictions });
const res = () => ({
  setHeader: vi.fn(),
  status: vi.fn().mockReturnThis(),
  json: vi.fn(),
});
describe("canonical discovery and configured cutoffs", () => {
  it('selects the most predicted films from the full eligible pool before taking five, independently of BMS rank', async () => {
    const s = setup();
    for (const [id, count] of [['108', 10], ['106', 2], ['101', 1]] as const)
      for (let i = 0; i < count; i++) s.records.set(`predict_communities/${id}/entries/member-${i}`, { openingLakh: 6000 });
    const result = await s.service.discovery();
    expect(result.movies.map(row => [row.movie.movieId, row.rank, row.predictionCount])).toEqual([
      ['108', 1, 10], ['106', 2, 2], ['101', 3, 1], ['102', 4, 0], ['103', 5, 0],
    ]);
    s.records.delete('predict_challenges/108');
    expect((await s.service.movie('108')).challenge.accepting).toBe(true);
    expect(predictTopFive({ movies: movies.map(row => row.movieId === '108' ? { ...row, releaseDate: '2026-10-16' } : row) }, new Date(at), { '108': 100, '106': 2 })[0].movieId).toBe('106');
  });
  it("keeps catalogue order and fills five eligible upcoming slots", () => {
    const released = {
      ...movie(100),
      releaseDate: "2026-10-16",
      dailyGain: 999999,
    };
    const pool = [...movies, released];
    expect(predictTopFive({ movies: pool }, new Date(at))).toEqual(movies.slice(0,5));

    expect(predictTopFive({ movies: pool }, new Date(at))).toHaveLength(5);
  });
  it("retains canonical tie breaks, unknown release dates", () => {
    const pool = movies.slice(0, 4).map((row) => ({ ...row, dailyGain: null }));
    pool[0].releaseDate = null as any;
    expect(
      predictTopFive({ movies: pool }, new Date(at)).map((row) => row.movieId),
    ).toEqual(['101','102','103','104']);

    expect(predictTopFive({ movies: pool }, new Date(at))).toHaveLength(4);
  });
  it("opens verified TBA films without fabricating a release date or cutoff", async () => {
    const s = setup();
    s.records.delete("predict_challenges/101");
    s.setPool({
      movies: [{ ...movies[0], releaseDate: null }, ...movies.slice(1)],
      status: "available",
      sourceUpdatedAt: at,
    });
    const data = await s.service.discovery();
    expect(data.movies).toHaveLength(5);
    expect(data.movies[0].challenge).toMatchObject({
      accepting: true,
      reason: "Open for predictions · Release date TBA",
      deadlineAt: null,
    });
    expect(s.records.get("predict_challenges/101")).toMatchObject({
      releaseDateSnapshot: null, firstShowAt: null, deadlineAt: null, deadlinePolicy: "pending_release_date",
    });
    expect(JSON.stringify(data)).not.toMatch(
      /private@example|openingLakh|username/,
    );
  });
  it("fails closed on changed releases and unknown current metadata", () => {
    expect(
      challengeState(
        challenge(),
        { ...movies[0], releaseDate: "2026-12-01" },
        new Date(at),
      ).accepting,
    ).toBe(false);
    expect(challengeState(challenge(), null, new Date(at)).accepting).toBe(
      false,
    );
  });
  it("only administrators configure verified timing, and closed challenges cannot be reopened", async () => {
    const s = setup();
    const fields = {
      action: "configure",
      movieId: "101",
      opensAt: at,
      deadlineAt: "2026-11-04T17:00:00.000Z",
      firstShowAt: "2026-11-04T18:30:00.000Z",
      evidence: "Verified official theatrical timing",
      status: "open",
    };
    await expect(s.service.configure(account, fields)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      s.service.configure(
        { uid: "admin", profile: { isAdmin: true } },
        { ...fields, deadlineAt: "2026-11-05T05:00:00.000Z" },
      ),
    ).rejects.toMatchObject({ status: 400 });
    const configured = await s.service.configure(
      { uid: "admin", profile: { isAdmin: true } },
      fields,
    );
    expect(configured.challenge.accepting).toBe(true);
    s.setTime("2026-11-04T17:01:00.000Z");
    await expect(
      s.service.configure(
        { uid: "admin", profile: { isAdmin: true } },
        { ...fields, deadlineAt: "2026-11-04T18:00:00.000Z" },
      ),
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe("TBA prediction lifecycle", () => {
  function undated() {
    const s = setup();
    s.records.delete("predict_challenges/101");
    const pool = [{ ...movies[0], releaseDate: null }, ...movies.slice(1)];
    s.setPool({ movies: pool, status: "available", sourceUpdatedAt: at });
    return { ...s, pool };
  }
  it("opens a direct link and permits saving and editing a verified TBA movie", async () => {
    const s = undated();
    expect((await s.service.movie("101")).challenge.accepting).toBe(true);
    expect((await s.service.submit(account, batch())).results[0].status).toBe("saved");
    const edited = await s.service.submit(account, batch([{ ...input("101", 8500), version: 1 }], "request-tba-edit-123456789"));
    expect(edited.results[0]).toMatchObject({ status: "saved", edited: true, prediction: { version: 2, openingLakh: 8500 } });
    expect((await s.service.averages(["101"])).averages[0].averageOpeningLakh).toBe(8500);
    expect((await s.service.community(account, "101")).predictions).toHaveLength(1);
  });
  it("adopts the first announced date, preserving existing picks and locking new saves/edits at cutoff", async () => {
    const s = undated();
    await s.service.discovery();
    await s.service.submit(account, batch());
    s.setPool({ movies, status: "available", sourceUpdatedAt: at });
    const detail = await s.service.movie("101");
    expect(detail.challenge).toMatchObject({ accepting: true, deadlineAt: "2026-11-04T18:29:59.999Z", revision: 2 });
    expect(s.records.get("predict_challenges/101").firstShowAt).toBeNull();
    expect((await s.service.owned(account, ["101"])).predictions[0].openingLakh).toBe(6500);
    s.setTime("2026-11-04T18:29:59.999Z");
    const edited = await s.service.submit(account, batch([{ ...input("101", 8500), version: 1 }], "request-tba-cutoff-1234567"));
    expect(edited.results[0].status).toBe("closed");
    s.records.set("users/new", profile("new"));
    expect((await s.service.submit({ uid: "new", profile: profile("new") }, batch())).results[0].status).toBe("closed");
  });
  it("checks a newly announced cutoff inside submission even if the user has not reloaded", async () => {
    const s = undated();
    await s.service.discovery();
    s.setPool({ movies: [{ ...movies[0], releaseDate: "2026-10-17" }, ...movies.slice(1)], status: "available", sourceUpdatedAt: at });
    s.setTime("2026-10-16T18:30:00.000Z");
    expect((await s.service.submit(account, batch())).results[0].status).toBe("closed");
    expect(s.records.get("predict_challenges/101").deadlineAt).toBe("2026-10-16T18:29:59.999Z");
  });
  it("does not open unverified/malformed movies, override a pause, or extend a previously dated challenge", async () => {
    const s = undated();
    await s.service.discovery();
    const pending = s.records.get("predict_challenges/101");
    for (const movie of [{ ...s.pool[0], upcoming: false }, { ...s.pool[0], releaseDate: "invalid" }, { ...s.pool[0], eventId: "ET00000999" }])
      expect(challengeState(pending, movie, new Date(at)).accepting).toBe(false);
    expect(challengeState({ ...pending, deadlineAt: at }, s.pool[0], new Date(at)).accepting).toBe(false);
    s.records.set("predict_challenges/101", { ...pending, status: "paused" });
    s.setPool({ movies, status: "available", sourceUpdatedAt: at });
    expect((await s.service.movie("101")).challenge.accepting).toBe(false);
    expect(s.records.get("predict_challenges/101").status).toBe("paused");
    s.records.set("predict_challenges/101", challenge());
    s.setPool({ movies: [{ ...movies[0], releaseDate: "2026-12-01" }, ...movies.slice(1)], status: "available", sourceUpdatedAt: at });
    expect((await s.service.movie("101")).challenge.accepting).toBe(false);
    expect(s.records.get("predict_challenges/101").deadlineAt).toBe(challenge().deadlineAt);
  });
});
describe("authenticated, idempotent partial batches", () => {
  it("saves SUPER HIT through the same secure prediction transaction and retains older verdicts", async () => {
    const s = setup();
    const result = await s.service.submit(
      account,
      batch([input("101", 4250, "SUPER HIT")]),
    );
    expect(result.results[0].prediction.verdict).toBe("SUPER HIT");
    expect(
      s.records.get("predict_members/member/entries/101").openingLakh,
    ).toBe(4250);
    await s.service.submit(
      account,
      batch([input("102", 6500, "HIT")], "request-other-verdict-00001"),
    );
    expect(s.records.get("predict_members/member/entries/102").verdict).toBe(
      "HIT",
    );
  });
  it("does not misreport SDK startup, permissions or provider failures as an expired member session", async () => {
    const s = setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const code of [
      "ERR_MODULE_NOT_FOUND",
      "auth/insufficient-permission",
      "auth/internal-error",
    ]) {
      s.verify.mockRejectedValueOnce(
        Object.assign(Error("private provider detail"), { code }),
      );
      await expect(
        s.service.identity({ headers: { authorization: "Bearer valid" } }),
      ).rejects.toMatchObject({ status: 503 });
    }
    expect(JSON.stringify(log.mock.calls)).not.toMatch(
      /private provider detail|Bearer valid/,
    );
    s.verify.mockRejectedValueOnce(
      Object.assign(Error(), { code: "auth/id-token-expired" }),
    );
    await expect(
      s.service.identity({ headers: { authorization: "Bearer valid" } }),
    ).rejects.toMatchObject({ status: 401 });
  });
  it("authenticates server identity and rejects anonymous, invalid, unverified and suspended sessions", async () => {
    const s = setup();
    await expect(s.service.identity({ headers: {} })).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      s.service.identity({ headers: { authorization: "Bearer invalid" } }),
    ).rejects.toMatchObject({ status: 401 });
    expect(
      (await s.service.identity({ headers: { authorization: "Bearer valid" } }))
        .uid,
    ).toBe("member");
    s.records.set("users/member", { ...profile(), isSuspended: true });
    await expect(
      s.service.identity({ headers: { authorization: "Bearer valid" } }),
    ).rejects.toMatchObject({ status: 403 });
    const unverified = createPredictService({
      db: s.db,
      verify: async () => ({ uid: "member", email_verified: false }),
    });
    s.records.set("users/member", {
      ...profile(),
      requiresEmailVerification: true,
    });
    await expect(
      unverified.identity({ headers: { authorization: "Bearer valid" } }),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("saves one film only, keeps integer precision and mirrors its own exact community membership", async () => {
    const s = setup(),
      result = await s.service.submit(account, batch([input("101", 4250)]));
    expect(result.results[0].prediction.openingLakh).toBe(4250);
    expect(s.records.get("predict_members/member/entries/101").verdict).toBe(
      "BLOCKBUSTER",
    );
    expect(s.records.has("predict_members/member/entries/102")).toBe(false);
    expect(
      [...s.records.keys()].filter((key) =>
        key.startsWith("predict_communities/101/entries/"),
      ),
    ).toHaveLength(1);
  });
  it("submits all five complete selections and never requires the other three catalogue films", async () => {
    const s = setup();
    const result = await s.service.submit(
      account,
      batch(movies.slice(0, 5).map((row) => input(row.movieId))),
    );
    expect(result.results.filter((row) => row.status === "saved")).toHaveLength(
      5,
    );
  });
  it.each([
    input("101", 42.5),
    input("101", 0),
    input("101", 50),
    input("101", -50),
    input("101", 30050),
    input("101", 50, "FAKE"),
    { movieId: "101", verdict: "HIT", version: 0 },
  ])("rejects incomplete/invalid numeric or verdict input %o", async (row) => {
    const s = setup();
    await expect(
      s.service.submit(account, batch([row as any])),
    ).rejects.toMatchObject({ status: 400 });
    expect(s.records.has("predict_members/member/entries/101")).toBe(false);
  });
  it("does not accept caller-selected user IDs or duplicate movie rows", async () => {
    const s = setup();
    await expect(
      s.service.submit(account, { ...batch(), userId: "other" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      s.service.submit(account, batch([input(), input()])),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("coalesces repeated callbacks, refuses reused keys with different payloads, and creates no duplicate entries", async () => {
    const s = setup();
    const [a, b] = await Promise.all([
      s.service.submit(account, batch()),
      s.service.submit(account, batch()),
    ]);
    expect([a, b].filter((result) => result.replayed)).toHaveLength(1);
    expect(s.records.get("predict_members/member/entries/101").version).toBe(1);
    await expect(
      s.service.submit(account, batch([input("101", 7000)])),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("saves eligible films while individually rejecting closed and unknown films", async () => {
    const s = setup();
    s.records.set("predict_challenges/102", {
      ...challenge("102"),
      deadlineAt: "2026-10-16T14:00:00.000Z",
    });
    const result = await s.service.submit(
      account,
      batch([input(), input("102"), input("999")]),
    );
    expect(result.results.map((row) => row.status)).toEqual([
      "saved",
      "closed",
      "closed",
    ]);
    expect(s.records.has("predict_members/member/entries/102")).toBe(false);
  });
  it("preserves submission time, tracks edits and enforces version conflicts before cutoff", async () => {
    const s = setup();
    await s.service.submit(account, batch());
    s.setTime("2026-10-16T16:00:00.000Z");
    const result = await s.service.submit(
      account,
      batch([input("101", 7000, "HIT", 1)], "request-00000000000000002"),
    );
    const updated = result.results[0].prediction;
    expect(updated.submittedAt).toBe(at);
    expect(updated.updatedAt).toBe("2026-10-16T16:00:00.000Z");
    expect(updated.editCount).toBe(1);
    expect(s.records.has("predict_members/member/entries/101/edits/2")).toBe(
      true,
    );
    const conflict = await s.service.submit(
      account,
      batch([input("101", 7500, "HIT", 1)], "request-00000000000000003"),
    );
    expect(conflict.results[0].status).toBe("conflict");
    expect(
      s.records.get("predict_members/member/entries/101").openingLakh,
    ).toBe(7000);
  });
  it("rejects both new predictions and edits at the deadline", async () => {
    const s = setup();
    await s.service.submit(account, batch());
    s.setTime("2026-11-04T17:00:00.000Z");
    const result = await s.service.submit(
      account,
      batch(
        [input("101", 7500, "HIT", 1), input("102")],
        "request-00000000000000002",
      ),
    );
    expect(result.results.every((row) => row.status === "closed")).toBe(true);
    expect(
      s.records.get("predict_members/member/entries/101").openingLakh,
    ).toBe(6500);
  });
  it("preserves stable saved identities when rankings change or a movie leaves the source pool", async () => {
    const s = setup();
    await s.service.submit(account, batch());
    s.setPool({
      movies: movies.slice(1),
      status: "available",
      sourceUpdatedAt: at,
    });
    const mine = await s.service.mine(account);
    expect(mine.predictions[0].movieId).toBe("101");
    expect(mine.predictions[0].movie.title).toBe(movies[0].title);
    expect((await s.service.movie("101")).challenge.accepting).toBe(false);
  });
  it("throttles abusive authenticated reads while allowing safe receipt replays", async () => {
    const s = setup();
    await s.service.submit(account, batch());
    for (let i = 0; i < 39; i++) await s.service.owned(account, ["101"]);
    await expect(s.service.owned(account, ["101"])).rejects.toMatchObject({
      status: 429,
    });
    expect((await s.service.submit(account, batch())).replayed).toBe(true);
  });
});
describe("per-movie community privacy and pagination", () => {
  it("a prediction for A never unlocks B and access is checked before community queries", async () => {
    const s = setup();
    await s.service.submit(account, batch());
    await expect(s.service.community(account, "102")).rejects.toMatchObject({
      status: 403,
    });
    expect(s.queries).not.toContain("predict_communities/102/entries");
    expect(
      (await s.service.community(account, "101")).predictions,
    ).toHaveLength(1);
  });
  it("only returns public profile fields, excludes deleted/restricted profiles and bounds pages", async () => {
    const s = setup();
    await s.service.submit(account, batch());
    for (let i = 0; i < 24; i++) {
      const uid = `reader-${i}`;
      s.records.set("users/" + uid, profile(uid));
      s.records.set("predict_communities/101/entries/" + uid, {
        userId: uid,
        openingLakh: 5000,
        verdict: "HIT",
        submittedAt: `2026-10-15T12:${String(i).padStart(2, "0")}:00.000Z`,
        updatedAt: at,
      });
    }
    s.records.delete("users/reader-23");
    s.records.set("users/reader-22", { ...profile(), isShadowBanned: true });
    const first = await s.service.community(account, "101");
    expect(first.predictions.length).toBeLessThanOrEqual(20);
    expect(first.nextCursor).toBeTruthy();
    expect(JSON.stringify(first)).not.toMatch(
      /private@example|private-phone|userId/,
    );
    const second = await s.service.community(account, "101", first.nextCursor);
    expect(
      second.predictions.some((row) =>
        first.predictions.some((old) => old.id === row.id),
      ),
    ).toBe(false);
  });
  it("direct anonymous API calls cannot fetch community lists and all responses prohibit shared caching", async () => {
    const s = setup(),
      handler = createPredictHandler(() => s.service),
      response = res();
    await handler(
      {
        method: "GET",
        query: { action: "community", movie: "101" },
        headers: {},
      },
      response,
    );
    expect(response.status).toHaveBeenCalledWith(401);
    expect(s.queries).toHaveLength(0);
    expect(response.setHeader).toHaveBeenCalledWith(
      "Cache-Control",
      "private, no-store",
    );
    expect(response.setHeader).toHaveBeenCalledWith("Vary", "Authorization");
  });
  it("rejects oversized and malformed requests and unauthorized methods", async () => {
    const s = setup(),
      handler = createPredictHandler(() => s.service);
    for (const [method, body, status] of [
      ["DELETE", {}, 405],
      ["POST", "{", 400],
      ["POST", "x".repeat(12001), 413],
    ] as const) {
      const response = res();
      await handler(
        { method, body, headers: { authorization: "Bearer valid" } },
        response,
      );
      expect(response.status).toHaveBeenCalledWith(status);
    }
  });
});

it("creates stable challenges using the approved previous-day 11:59 PM IST policy without inventing a first-show time", async () => {
  const s = setup();
  s.records.delete("predict_challenges/101");
  const data = await s.service.discovery();
  expect(data.movies[0].challenge.accepting).toBe(true);
  const stored = s.records.get("predict_challenges/101");
  expect(stored.deadlineAt).toBe("2026-11-04T18:29:59.999Z");
  expect(stored.firstShowAt).toBeNull();
  s.setPool({
    movies: [{ ...movies[0], releaseDate: "2026-12-01" }, ...movies.slice(1)],
    status: "available",
    sourceUpdatedAt: at,
  });
  const next = await s.service.discovery();
  expect(next.movies[0].challenge.accepting).toBe(false);
  expect(s.records.get("predict_challenges/101").deadlineAt).toBe(
    stored.deadlineAt,
  );
});

describe("private data deletion", () => {
  it("requires recent server-verified authentication and the immutable account deletion marker", async () => {
    const s = setup();
    await expect(
      s.service.deleteAccountData({
        uid: "member",
        authTime: +new Date(at) / 1000,
      }),
    ).rejects.toMatchObject({ status: 403 });
    s.records.set("account_deletions/member", { requestedAt: at });
    await expect(
      s.service.deleteAccountData({
        uid: "member",
        authTime: +new Date(at) / 1000 - 301,
      }),
    ).rejects.toMatchObject({ status: 401 });
  });
  it("removes only the deleting owner’s entries, community mirrors, edit history and receipts; retries are safe", async () => {
    const s = setup();
    await s.service.submit(account, batch());
    s.records.set("predict_members/member/entries/101/edits/2", {
      openingLakh: 5000,
    });
    s.records.set("predict_members/other/entries/101", { userId: "other" });
    s.records.set("predict_communities/101/entries/other", { userId: "other" });
    s.records.set("account_deletions/member", { requestedAt: at });
    s.records.delete("users/member");
    const deleting = createPredictService({
      db: s.db,
      verify: async () => ({ uid: "member", auth_time: +new Date(at) / 1000 }),
      clock: () => new Date(at),
    });
    const owner = await deleting.identity(
      { headers: { authorization: "Bearer valid" } },
      { deleting: true },
    );
    await deleting.deleteAccountData(owner);
    await deleting.deleteAccountData(owner);
    expect(
      [...s.records.keys()].some((path) =>
        path.startsWith("predict_members/member"),
      ),
    ).toBe(false);
    expect(s.records.has("predict_members/other/entries/101")).toBe(true);
    expect(
      [...s.records.keys()].filter((path) =>
        path.startsWith("predict_communities/101/entries/"),
      ),
    ).toEqual(["predict_communities/101/entries/other"]);
    expect(s.records.has("predict_challenges/101")).toBe(true);
  });
});

describe("public community averages", () => {
  it('counts all films once, including films outside the requested cards, without reading participant records', async () => {
    const s = setup();
    await s.service.submit(account, batch([input('101', 5000), input('102', 6000)]));
    const result = await s.service.averages(['101'], { includeTotal: true });
    expect(result).toEqual({ averages: [{ movieId: '101', predictionCount: 1, averageOpeningLakh: 5000 }], totalPredictions: 2 });
    const edit = batch([{ ...input('101', 7000), version: 1 }], 'request-total-edit-123456789');
    await s.service.submit(account, edit);await s.service.submit(account, edit);
    expect((await s.service.averages(['101'], { includeTotal: true })).totalPredictions).toBe(2);
    s.records.set('account_deletions/member', { requestedAt: at });
    await s.service.deleteAccountData({ uid: 'member', authTime: +new Date(at) / 1000 });
    expect((await s.service.averages(['101'], { includeTotal: true })).totalPredictions).toBe(0);
  });
  it("averages every existing prediction, beyond the community page size, without exposing members", async () => {
    const s = setup();
    for (let i = 0; i < 45; i++) s.records.set(`predict_communities/101/entries/user-${i}`, {
      openingLakh: 5000 + i * 50, userId: `private-${i}`, status: "active", verdict: "HIT",
    });
    const before = structuredClone([...s.records]);
    expect(await s.service.averages(["101", "102"])).toEqual({ averages: [
      { movieId: "101", predictionCount: 45, averageOpeningLakh: 6100 },
    ] });
    expect([...s.records]).toEqual(before);
  });
  it("reflects new users, edits and deletion exactly once, including receipt replays and version conflicts", async () => {
    const s = setup();
    await s.service.submit(account, batch([input("101", 5000)]));
    s.records.set("users/other", profile("other"));
    await s.service.submit({ uid: "other", profile: profile("other") }, batch([input("101", 8000)]));
    expect((await s.service.averages(["101"])).averages[0]).toMatchObject({ predictionCount: 2, averageOpeningLakh: 6500 });
    const edit = batch([{ ...input("101", 10000), version: 1 }], "request-edit-average-12345678");
    await s.service.submit(account, edit);
    await s.service.submit(account, edit);
    await s.service.submit(account, batch([input("101", 3000)], "request-conflict-average-1234"));
    expect((await s.service.averages(["101"])).averages[0]).toMatchObject({ predictionCount: 2, averageOpeningLakh: 9000 });
    s.records.set("account_deletions/member", { requestedAt: at });
    await s.service.deleteAccountData({ uid: "member", authTime: +new Date(at) / 1000 });
    expect((await s.service.averages(["101"])).averages[0]).toMatchObject({ predictionCount: 1, averageOpeningLakh: 8000 });
    s.records.set("account_deletions/other", { requestedAt: at });
    await s.service.deleteAccountData({ uid: "other", authTime: +new Date(at) / 1000 });
    expect(await s.service.averages(["101"])).toEqual({ averages: [] });
  });
  it("serves anonymous aggregate requests without unlocking individual predictions", async () => {
    const s = setup();
    await s.service.submit(account, batch());
    const handler = createPredictHandler(() => s.service), response = res();
    await handler({ method: "GET", query: { action: "averages", movies: "101" } }, response);
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json.mock.calls[0][0]).toEqual({ averages: [{ movieId: "101", predictionCount: 1, averageOpeningLakh: 6500 }] });
    expect(s.verify).not.toHaveBeenCalled();
    const privateResponse = res();
    await handler({ method: "GET", query: { action: "community", movie: "101" } }, privateResponse);
    expect(privateResponse.status).toHaveBeenCalledWith(401);
    expect(response.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
  });
  it.each([[], ["../users"], ["101", "101"], ["101", "102", "103", "104", "105", "106"]])("rejects unbounded or invalid aggregate requests: %j", async ids => {
    const s = setup();
    await expect(s.service.averages(ids)).rejects.toMatchObject({ status: 400 });
    expect(s.queries).toEqual([]);
  });
});

it('reads only direct movie records and validates missing film identities with TMDB', async()=>{
  const {readPredictionCatalogue}=await import('../server/predict/catalogue.js');
  const paths:string[]=[];
  const db={doc:(path:string)=>{
    paths.push(path);
    return {get:async()=>({data:()=>path.endsWith('movie-1145110')?{
      movie:{id:'1145110',title:'King',releaseDate:'2026-12-24',updatedAt:at},
      listings:[{eventId:'ET00455480',sourceUrl:'https://in.bookmyshow.com/movies/chandigarh/king/ET00455480',publishedCount:'100K+',checkedAt:at}]
    }:undefined})};
  }};
  vi.stubEnv('TMDB_KEY','test');
  try {
    const result=await readPredictionCatalogue(db,new Date(at),async(url:URL)=>Response.json({id:881903,title:'Spirit',release_date:''}));
    expect(paths.every(path=>path.startsWith('bookmyshow_interest_cache/movie-'))).toBe(true);
    expect(result?.movies).toMatchObject([{movieId:'881903',totalInterested:null},{movieId:'1145110',totalInterested:100000}]);
  }finally{vi.unstubAllEnvs();}
});
