import {
  readLocalStorage,
  writeLocalStorage,
  removeLocalStorage,
} from "./browserStorage";
import {
  PREDICT_CONFIG,
  PREDICT_VERDICTS,
  validOpening,
  validPredictMovieId,
  PREDICT_HOME,
} from "./predict.js";
import type { PredictInput, PredictVerdict } from "../types/predict";
const KEY = "filmee:predict:draft:v1";
export interface MovieDraft {
  openingLakh: number;
  confirmed: boolean;
  verdict: PredictVerdict | null;
  excluded: boolean;
  version: number;
  editing?: boolean;
}
export interface PredictIntent {
  id: string;
  createdAt: number;
  returnTo: string;
  owner: string | null;
  predictions: PredictInput[];
  state: "pending" | "settled";
  awaitingAuth?: boolean;
}
export interface PredictDraft {
  schema: 1;
  expiresAt: number;
  movies: Record<string, MovieDraft>;
  intent: PredictIntent | null;
}
export const blankPrediction = (): MovieDraft => ({
  openingLakh: PREDICT_CONFIG.defaultLakh,
  confirmed: false,
  verdict: null,
  excluded: false,
  version: 0,
});
export const completePrediction = (draft?: MovieDraft) =>
  !!draft &&
  draft.confirmed &&
  validOpening(draft.openingLakh) &&
  PREDICT_VERDICTS.includes(draft.verdict as PredictVerdict);
export function readPredictDraft(): PredictDraft {
  const empty: PredictDraft = {
    schema: 1,
    expiresAt: Date.now() + PREDICT_CONFIG.draftDays * 86400000,
    movies: {},
    intent: null,
  };
  try {
    const raw = readLocalStorage(KEY);
    if (!raw || raw.length > 100000) return empty;
    const value = JSON.parse(raw);
    if (
      value.schema !== 1 ||
      !Number.isFinite(value.expiresAt) ||
      value.expiresAt <= Date.now() ||
      !value.movies ||
      typeof value.movies !== "object"
    )
      return empty;
    const movies: Record<string, MovieDraft> = {};
    for (const [id, item] of Object.entries(value.movies).slice(-100)) {
      const draft = item as MovieDraft;
      if (
        draft &&
        typeof draft === "object" &&
        validPredictMovieId(id) &&
        validOpening(draft.openingLakh) &&
        (draft.verdict === null || PREDICT_VERDICTS.includes(draft.verdict)) &&
        Number.isInteger(draft.version) &&
        draft.version >= 0
      )
        movies[id] = {
          ...draft,
          confirmed: draft.confirmed === true,
          excluded: draft.excluded === true,
        };
    }
    const intent = value.intent as PredictIntent | null;
    const validIntent =
      intent &&
      (intent.owner === null ||
        (typeof intent.owner === "string" && intent.owner.length <= 128)) &&
      /^[A-Za-z0-9_-]{16,80}$/.test(intent.id) &&
      intent.createdAt <= Date.now() + 60000 &&
      Date.now() - intent.createdAt < PREDICT_CONFIG.intentHours * 3600000 &&
      /^\/box-office(?:\?|\/predict\/)/.test(intent.returnTo) &&
      Array.isArray(intent.predictions) &&
      intent.predictions.length >= 1 &&
      intent.predictions.length <= 5 &&
      intent.predictions.every(
        (row) =>
          validPredictMovieId(row.movieId) &&
          validOpening(row.openingLakh) &&
          PREDICT_VERDICTS.includes(row.verdict) &&
          Number.isInteger(row.version) &&
          row.version >= 0,
      ) &&
      ["pending", "settled"].includes(intent.state);
    return { ...empty, ...value, movies, intent: validIntent ? intent : null };
  } catch {
    return empty;
  }
}
export function savePredictDraft(draft: PredictDraft) {
  writeLocalStorage(KEY, JSON.stringify(draft));
}
export function predictAuthDestination() {
  const intent = readPredictDraft().intent;
  return intent?.state === "pending" ? intent.returnTo : null;
}
export function cancelPredictIntent() {
  updatePredictDraft((draft) => ({ ...draft, intent: null }), true);
}
export function confirmPredictAuthentication() {
  const intent = getPredictDraftSnapshot().intent;
  if (!intent?.awaitingAuth || !predictIntentCurrent(intent)) return;
  updatePredictDraft((draft) =>
    draft.intent?.awaitingAuth && predictIntentCurrent(draft.intent)
      ? { ...draft, intent: { ...draft.intent, awaitingAuth: false } }
      : draft,
    true,
  );
}
export const predictIntentCurrent = (intent: PredictIntent) =>
  Date.now() - intent.createdAt < PREDICT_CONFIG.intentHours * 3600000 &&
  intent.createdAt <= Date.now() + 60000;
export function createPredictIntent(
  predictions: PredictInput[],
  owner: string | null,
  returnTo = PREDICT_HOME,
): PredictIntent {
  return {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    returnTo,
    owner,
    predictions: predictions.map((row) => ({ ...row })),
    state: "pending",
  };
}
export function clearPredictDraft() {
  clearTimeout(saveTimer);
  removeLocalStorage(KEY);
  snapshot = null;
  listeners.forEach((listener) => listener());
}

let snapshot: PredictDraft | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
export function getPredictDraftSnapshot() {
  return (snapshot ||= readPredictDraft());
}
export function subscribePredictDraft(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function updatePredictDraft(
  change: (draft: PredictDraft) => PredictDraft,
  immediate = false,
) {
  snapshot = change(getPredictDraftSnapshot());
  snapshot.expiresAt = Date.now() + PREDICT_CONFIG.draftDays * 86400000;
  clearTimeout(saveTimer);
  if (immediate) savePredictDraft(snapshot);
  else saveTimer = setTimeout(() => savePredictDraft(snapshot!), 100);
  listeners.forEach((listener) => listener());
  return snapshot;
}
export function persistPredictDraftNow() {
  const current = getPredictDraftSnapshot();
  clearTimeout(saveTimer);
  savePredictDraft(current);
  return readLocalStorage(KEY) === JSON.stringify(current);
}
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (snapshot) persistPredictDraftNow();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === KEY) {
      snapshot = readPredictDraft();
      listeners.forEach((listener) => listener());
    }
  });
}
