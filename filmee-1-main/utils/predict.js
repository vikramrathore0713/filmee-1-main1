import { rankTracker, trackerEligible, validDate } from "./bmsTracker.js";
import { indiaCalendarDate } from "./bookMyShow.js";
export const PREDICT_CONFIG = Object.freeze({
  minLakh: 100,
  maxLakh: 30000,
  stepLakh: 50,
  defaultLakh: 5000,
  metric: "opening_day_india_net",
  verdictMetric: "lifetime_theatrical_verdict",
  draftDays: 7,
  intentHours: 24,
  pageSize: 20,
});
export const PREDICT_VERDICTS = Object.freeze([
  "FLOP",
  "AVERAGE",
  "HIT",
  "SUPER HIT",
  "BLOCKBUSTER",
  "ATBB",
]);
export const validPredictMovieId = (value) =>
  typeof value === "string" && /^[1-9]\d{0,8}$/.test(value);
export const validOpening = (value) =>
  Number.isSafeInteger(value) &&
  value >= PREDICT_CONFIG.minLakh &&
  value <= PREDICT_CONFIG.maxLakh &&
  value % PREDICT_CONFIG.stepLakh === 0;
export const formatPrediction = (value) =>
  `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value / 100)} Cr`;
export const boundedPrediction = (value) =>
  Math.min(
    PREDICT_CONFIG.maxLakh,
    Math.max(
      PREDICT_CONFIG.minLakh,
      Math.round(value / PREDICT_CONFIG.stepLakh) * PREDICT_CONFIG.stepLakh,
    ),
  );
export function eligiblePredictionMovies(tracker, now = new Date()) {
  if (!tracker) return [];
  const today = indiaCalendarDate(now);
  return tracker.movies.filter(movie =>
    trackerEligible(movie, tracker.windowDays || 120, now) &&
    (movie.releaseDate === null || movie.releaseDate > today));
}
export function predictTopFive(tracker, now = new Date(), predictionCounts = null) {
  if (!tracker) return [];
  const eligible = eligiblePredictionMovies(tracker, now);
  if (predictionCounts) {
    const count = movie => predictionCounts[movie.movieId] ?? 0;
    // Keep the tracker's stable tie breaks within equal prediction counts.
    // Select from the entire eligible pool before taking five films.
    return [...new Set(eligible.map(count))].sort((a, b) => b - a)
      .flatMap(value => rankTracker(eligible.filter(movie => count(movie) === value),
        'daily', '', tracker.windowDays || 120, now)).slice(0, 5);
  }
  return rankTracker(
    eligible,
    "daily",
    "",
    tracker.windowDays || 120,
    now,
  );
}
export const PREDICT_DEADLINE_POLICY = "previous_day_2359_IST";
export const PREDICT_PENDING_RELEASE_POLICY = "pending_release_date";
export function releasePredictionCutoff(releaseDate) {
  if (!validDate(releaseDate)) return null;
  // Include the final minute of the preceding India calendar day.
  return new Date(
    Date.parse(releaseDate + "T00:00:00+05:30") - 1,
  ).toISOString();
}
export function challengeState(challenge, movie, now = new Date()) {
  if (!challenge)
    return { accepting: false, reason: "Awaiting verified cutoff" };
  if (challenge.status !== "open")
    return { accepting: false, reason: "Predictions paused" };
  if (!movie || !trackerEligible(movie, 3650, now))
    return { accepting: false, reason: "Release information unavailable" };
  if (
    challenge.eventId !== movie.eventId ||
    challenge.releaseDateSnapshot !== movie.releaseDate
  )
    return {
      accepting: false,
      reason: "Release changed · Cutoff under review",
    };
  if (movie.releaseDate && movie.releaseDate <= indiaCalendarDate(now))
    return { accepting: false, reason: "Prediction locked" };
  const start = Date.parse(challenge.opensAt),
    end = Date.parse(challenge.deadlineAt),
    show = Date.parse(challenge.firstShowAt);
  if (challenge.deadlinePolicy === PREDICT_PENDING_RELEASE_POLICY) {
    if (movie.releaseDate !== null || challenge.releaseDateSnapshot !== null ||
        challenge.deadlineAt !== null || challenge.firstShowAt !== null || !Number.isFinite(start))
      return { accepting: false, reason: "Awaiting verified cutoff" };
    return +now < start
      ? { accepting: false, reason: "Predictions open soon" }
      : { accepting: true, reason: "Open for predictions · Release date TBA" };
  }
  const approvedReleasePolicy =
    challenge.deadlinePolicy === PREDICT_DEADLINE_POLICY &&
    challenge.deadlineAt ===
      releasePredictionCutoff(challenge.releaseDateSnapshot);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    (!approvedReleasePolicy && (!Number.isFinite(show) || end > show))
  )
    return { accepting: false, reason: "Awaiting verified cutoff" };
  if (+now >= end) return { accepting: false, reason: "Prediction locked" };
  if (+now < start)
    return { accepting: false, reason: "Predictions open soon" };
  return { accepting: true, reason: "Open for predictions" };
}
export const predictionPath = (movieId) => `/box-office/predict/${movieId}`;
export const PREDICT_HOME = "/box-office?tab=predictions";
export function indiaPredictionTime(value) {
  return (
    new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    }).format(new Date(value)) + " IST"
  );
}
export function indiaInputToISO(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
  )
    throw new Error("Choose a valid India date and time.");
  const date = new Date(value + ":00+05:30");
  if (!Number.isFinite(+date))
    throw new Error("Choose a valid India date and time.");
  return date.toISOString();
}
