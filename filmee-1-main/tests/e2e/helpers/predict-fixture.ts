import type { Page } from "@playwright/test";
import { boxOfficeFixture } from "./box-office-fixture";
export const predictRows = Array.from({ length: 5 }, (_, index) => ({
  movie: {
    movieId: String(index + 101),
    eventId: "ET" + String(index + 101).padStart(8, "0"),
    title: [
      "The Last Screening",
      "A Very Long Upcoming Film Title for a Small Phone",
      "Northern Lights",
      "The Fifth Season",
      "Cinema Road",
    ][index],
    posterPath: null,
    releaseDate: "2026-11-05",
    totalInterested: 200000 - index * 10000,
  },
  rank: index + 1,
  challenge: {
    movieId: String(index + 101),
    accepting: true,
    reason: "Open for predictions",
    opensAt: "2026-10-01T00:00:00.000Z",
    deadlineAt: "2026-11-04T17:00:00.000Z",
    revision: 1,
  },
}));
export async function mockPredict(page: Page, { signedIn = false } = {}) {
  await page.clock.setFixedTime(new Date("2026-10-16T15:00:00.000Z"));
  const submissions: any[] = [],
    saved = new Map<string, any>(),
    communityRequests: string[] = [],
    collectionReads: string[] = [];
  let fail = false,
    totalPredictions: number | undefined,
    averages: any[] = [],
    ownError = 0,
    closed = false,
    trackerFailure = false,
    discoveryRows: any[] = predictRows;
  await page.addInitScript(
    ({ signedIn }) => {
      if (signedIn) localStorage.setItem("predict-fixture-user", "member");
      localStorage.setItem(
        "filmee:pwa-install-help-acknowledged:member",
        "true",
      );
    },
    { signedIn },
  );
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/src/firebase.ts*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `export const auth={authStateReady:async()=>{},get currentUser(){return localStorage.getItem('predict-fixture-user')?{uid:'member',getIdToken:async()=>'fixture-token'}:null;}};export const db={};export const firebaseApp={};export const authPersistenceReady=Promise.resolve();export const loadAnalytics=async()=>null;`,
    }),
  );
  await page.route("**/services/authSessionService.ts*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
 const user=()=>localStorage.getItem('predict-fixture-user')?{id:'member',username:'member',displayName:'Public member',isProfileSetup:true,requiresEmailVerification:localStorage.getItem('predict-fixture-verify')==='required',emailVerified:localStorage.getItem('predict-fixture-verify')!=='required',email:'fixture@example.com'}:null;
 export const authSessionService={getCachedUser:user,subscribe:callback=>{callback(user(),{loading:false});const notify=()=>callback(user(),{loading:false});window.addEventListener('predict-fixture-auth',notify);return()=>window.removeEventListener('predict-fixture-auth',notify);}};`,
    }),
  );
  await page.route("**/mockDb.ts*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
 const signIn=(verify=false)=>{localStorage.setItem('predict-fixture-user','member');if(verify)localStorage.setItem('predict-fixture-verify','required');window.dispatchEvent(new Event('predict-fixture-auth'));};
 export const DEFAULT_AVATAR='/filmee-mark.svg',TMDB_API='/api/tmdb',TMDB_IMAGE_BASE='/images',TMDB_BACKDROP_BASE='/images';
 export const mockDb={login:async()=>signIn(),register:async()=>signIn(true),isUsernameTaken:async()=>false,logout:async()=>{localStorage.removeItem('predict-fixture-user');window.dispatchEvent(new Event('predict-fixture-auth'));},getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:(_id,cb)=>{cb(0);return()=>{};},subscribeToDialogs:cb=>{cb([]);return()=>{};},subscribeToReviews:cb=>{cb([]);return()=>{};}};`,
    }),
  );
  await page.route("**/services/emailVerificationService.ts*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `export const verificationResendSeconds=()=>0,verificationEmailWasSent=()=>true,verificationEmailIsSending=()=>false,sendVerificationEmail=async()=>{},checkEmailVerification=async()=>{localStorage.removeItem('predict-fixture-verify');window.dispatchEvent(new Event('predict-fixture-auth'));return true;};`,
    }),
  );
  await page.route("**/api/tmdb*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.route("**/api/box-office?**", async (route) => {
    const url = new URL(route.request().url());
    collectionReads.push(url.href);
    await route.fulfill({
      json: await boxOfficeFixture(
        url.searchParams.get("language") || "All",
        url.searchParams.get("movie") || undefined,
      ),
    });
  });
  await page.route("**/api/predict?**", async (route) => {
    const url = new URL(route.request().url()),
      action = url.searchParams.get("action") || "discovery",
      id = url.searchParams.get("movie");
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      submissions.push(body);
      if (fail) {
        await route.fulfill({
          status: 503,
          json: { error: "Temporary connection failure" },
        });
        return;
      }
      const results = body.predictions.map((item: any) => {
        if (closed && item.movieId === "102")
          return {
            movieId: item.movieId,
            status: "closed",
            message: "Prediction locked",
          };
        const old = saved.get(item.movieId),
          entry = {
            ...item,
            movie: (discoveryRows.find(
              (row) => row.movie.movieId === item.movieId,
            ) || predictRows.find(row => row.movie.movieId === item.movieId))!.movie,
            submittedAt: old?.submittedAt || "2026-10-16T15:00:00.000Z",
            updatedAt: "2026-10-16T15:01:00.000Z",
            version: (old?.version || 0) + 1,
            editCount: old ? 1 : 0,
          };
        saved.set(item.movieId, entry);
        return {
          movieId: item.movieId,
          status: "saved",
          prediction: entry,
          edited: !!old,
        };
      });
      await route.fulfill({ json: { results } });
      return;
    }
    if (action === "averages") {
      await route.fulfill({ json: { averages, ...(url.searchParams.get('total') === '1' ? { totalPredictions: totalPredictions ?? averages.reduce((sum, row) => sum + row.predictionCount, 0) } : {}) } });
      return;
    }
    if (action === "discovery") {
      await route.fulfill(
        trackerFailure
          ? { status: 503, json: { error: "BMS unavailable" } }
          : {
              json: {
                movies: discoveryRows,
                status: "available",
                sourceUpdatedAt: "2026-10-16T15:00:00.000Z",
              },
            },
      );
      return;
    }
    if (action === "movie") {
      const row = discoveryRows.find((row: any) => row.movie.movieId === id)
        || predictRows.find((row) => row.movie.movieId === id);
      await route.fulfill(
        row
          ? { json: row }
          : { status: 404, json: { error: "Unavailable movie" } },
      );
      return;
    }
    if (!route.request().headers().authorization) {
      await route.fulfill({
        status: 401,
        json: { error: "Sign in to continue." },
      });
      return;
    }
    if (action === "own") {
      if (ownError) {
        await route.fulfill({ status: ownError, json: { error: ownError === 401 ? "Your session expired. Please sign in again." : "Predictions are temporarily unavailable. Your draft is preserved." } });
        return;
      }
      const ids = url.searchParams.get("movies")!.split(",");
      await route.fulfill({
        json: { predictions: ids.map((id) => saved.get(id)).filter(Boolean) },
      });
      return;
    }
    if (action === "mine") {
      await route.fulfill({
        json: {
          predictions: [...saved.values()].map((entry) => ({
            ...entry,
            challenge: predictRows.find(
              (row) => row.movie.movieId === entry.movieId,
            )!.challenge,
          })),
          nextCursor: null,
        },
      });
      return;
    }
    if (action === "community") {
      communityRequests.push(id!);
      if (!saved.has(id!)) {
        await route.fulfill({
          status: 403,
          json: { error: "Submit for this movie first." },
        });
        return;
      }
      await route.fulfill({
        json: {
          predictions: [
            {
              id: "public-member",
              username: "cinefan",
              displayName: "Cinema fan",
              avatar: null,
              openingLakh: 5500,
              verdict: "HIT",
              submittedAt: "2026-10-16T15:00:00.000Z",
            },
          ],
          nextCursor: null,
        },
      });
      return;
    }
    await route.fulfill({ status: 400, json: { error: "Unknown action" } });
  });
  return {
    submissions,
    setAverages: (value: any[]) => { averages = value; },
    setTotalPredictions: (value: number) => { totalPredictions = value; },
    saved,
    communityRequests,
    collectionReads,
    setDiscovery: (rows: any[]) => {
      discoveryRows = rows;
    },
    setTrackerFailure: (value: boolean) => {
      trackerFailure = value;
    },
    setFailure: (value: boolean) => {
      fail = value;
    },
    setOwnError: (status: number) => { ownError = status; },
    setClosed: (value: boolean) => {
      closed = value;
    },
  };
}
export const openPredict = (
  page: Page,
  start = "/box-office?tab=predictions",
) =>
  page.goto(
    "/tests/e2e/fixtures/predict.html?start=" + encodeURIComponent(start),
  );
