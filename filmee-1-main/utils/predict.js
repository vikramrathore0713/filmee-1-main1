import { indiaCalendarDate } from "./bookMyShow.js";
export const validDate=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value+'T00:00:00Z')) && new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
export function releaseWindow(days=120,now=new Date()){
 const start=indiaCalendarDate(now),end=new Date(start+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+days);
 return {start,end:end.toISOString().slice(0,10),days};
}
export function upcomingMovie(movie,days=120,now=new Date()){
 if(movie.releaseDate===null)return movie.upcoming===true;
 if(!validDate(movie.releaseDate))return false;
 const {start,end}=releaseWindow(days,now);return movie.releaseDate>=start && movie.releaseDate<=end;
}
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
export function eligiblePredictionMovies(catalogue, now = new Date()) {
  if (!catalogue) return [];
  const today = indiaCalendarDate(now);
  return catalogue.movies.filter(movie =>
    upcomingMovie(movie, catalogue.windowDays || 120, now) &&
    (movie.releaseDate === null || movie.releaseDate > today));
}
export function predictTopFive(catalogue, now = new Date(), predictionCounts = null) {
  if (!catalogue) return [];
  const eligible = eligiblePredictionMovies(catalogue, now);
  // Stable sort keeps catalogue order for equal prediction counts.
  return eligible.sort((a,b) =>
    (predictionCounts?.[b.movieId] ?? 0) - (predictionCounts?.[a.movieId] ?? 0)
  ).slice(0,5);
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
  if (!movie || !upcomingMovie(movie, 3650, now))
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
