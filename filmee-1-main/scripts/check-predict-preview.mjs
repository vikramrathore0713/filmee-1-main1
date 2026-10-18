import assert from "node:assert/strict";
import { predictTopFive, PREDICT_CONFIG } from "../utils/predict.js";
const base = process.env.PREDICT_PREVIEW_URL;
assert.ok(
  [
    "https://filmee-1-main1-git-preview-filmee-predict-harry-team3.vercel.app",
    "https://filmee-1-main1-git-preview-filmee-predict-reference-harry-team3.vercel.app",
    "https://filmee-1-main1-git-preview-predict-community-harry-team3.vercel.app",
    "https://filmee-1-main1-git-preview-predict-share-harry-team3.vercel.app",
  ].includes(base),
  "Only a reviewed Predict preview may be checked.",
);
async function get(path, options = {}) {
  const response = await fetch(base + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
    redirect: "error",
    ...options,
  });
  const body = await response.text();
  assert.match(
    response.headers.get("content-type") || "",
    /json/,
    `${path} returned HTTP ${response.status} (${response.headers.get("x-vercel-error") || "no Vercel code"}): ${body.slice(0, 250)}`,
  );
  return { response, data: JSON.parse(body) };
}
const checks = await Promise.allSettled([
  get("/api/bookmyshow-interests?tracker=1"),
  get("/api/predict?action=discovery"),
  get("/api/predict?action=community&movie=1"),
]);
for (let index = 0; index < checks.length; index++) {
  const result = checks[index];
  console.log(
    `Preview endpoint ${index + 1}:`,
    result.status === "fulfilled"
      ? `HTTP ${result.value.response.status}`
      : result.reason.message,
  );
}
const tracker = checks[0].status === "fulfilled" ? checks[0].value : null,
  discovery = checks[1].status === "fulfilled" ? checks[1].value : null;
assert.ok(
  tracker && discovery,
  "The deployed BMS and Predict endpoints must return JSON. See the endpoint diagnostics above.",
);
assert.equal(
  tracker.response.status,
  200,
  "Canonical BMS Tracker must be available.",
);
assert.equal(
  discovery.response.status,
  200,
  "Prediction discovery must load on the deployed preview.",
);
assert.deepEqual(
  discovery.data.movies.map((row) => row.movie.movieId),
  predictTopFive(tracker.data).map((movie) => movie.movieId),
);
assert.equal(discovery.data.config.minLakh, PREDICT_CONFIG.minLakh);
assert.equal(discovery.data.config.maxLakh, PREDICT_CONFIG.maxLakh);
assert.equal(discovery.data.predictions, undefined);
const movieId = discovery.data.movies[0]?.movie.movieId || "1";
for (const [path, options] of [
  [`/api/predict?action=community&movie=${movieId}`, {}],
  [`/api/predict?action=mine`, {}],
  [
    `/api/predict?action=community&movie=${movieId}`,
    { headers: { Authorization: "Bearer invalid-public-test-token" } },
  ],
  [
    "/api/predict",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "submit",
        requestId: "unauthorized-preview-check",
        predictions: [
          { movieId, openingLakh: 100, verdict: "HIT", version: 0 },
        ],
      }),
    },
  ],
]) {
  const result = await get(path, options);
  assert.equal(
    result.response.status,
    401,
    `Anonymous and forged-token requests must be rejected: ${path} returned ${result.response.status} ${JSON.stringify(result.data)}`,
  );
  assert.match(result.response.headers.get("cache-control"), /no-store/);
}
console.log(
  `Deployed preview: ${discovery.data.movies.length} real BMS-ranked films; ₹1–300 Cr range; anonymous lists/submission and forged-token access rejected. No account or participant was created.`,
);
