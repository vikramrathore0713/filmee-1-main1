import { auth } from "../src/firebase";
import type {
  PredictRow,
  SavedPrediction,
  CommunityPrediction,
  PredictInput,
  PredictResult,
  PredictionAverage,
} from "../types/predict";
export class PredictRequestError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = "PredictRequestError";
  }
}
async function request<T>(
  params: Record<string, string>,
  body?: unknown,
  signal?: AbortSignal,
  retry = true,
  expectedUid?: string,
): Promise<T> {
  const authenticated =
    Boolean(body) || ["mine", "community", "own"].includes(params.action);
  let token: string | undefined;
  if (authenticated) {
    await auth.authStateReady();
    if (!auth.currentUser) throw new PredictRequestError("Sign in to continue.", 401);
    if (expectedUid && auth.currentUser.uid !== expectedUid)
      throw new Error(
        "Your account changed. Review your draft and submit again.",
      );
    try {
      token = await auth.currentUser.getIdToken(!retry);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (["auth/user-token-expired", "auth/invalid-user-token", "auth/user-disabled"].includes(code || ""))
        throw new PredictRequestError("Your session expired. Please log in again. Your draft is preserved.", 401);
      throw new PredictRequestError("We couldn’t check your session. Please try again; your draft is preserved.", 503);
    }
  }
  const response = await fetch("/api/predict?" + new URLSearchParams(params), {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
      : AbortSignal.timeout(20000),
  });
  if (response.status === 401 && authenticated && retry)
    return request(params, body, signal, false, expectedUid);
  const data = await response.json();
  if (!response.ok)
    throw new PredictRequestError(data.error || "Predictions are temporarily unavailable.", response.status);
  return data;
}
export const discoverPredictions = (signal?: AbortSignal) =>
  request<{ movies: PredictRow[]; status: string; sourceUpdatedAt: string }>(
    { action: "discovery" },
    undefined,
    signal,
  );
export const fetchPredictMovie = (movieId: string, signal?: AbortSignal) =>
  request<PredictRow>({ action: "movie", movie: movieId }, undefined, signal);
export const fetchPredictionAverages = (ids: string[], signal?: AbortSignal, includeTotal = false) =>
  request<{ averages: PredictionAverage[]; totalPredictions?: number }>(
    { action: "averages", movies: ids.join(","), ...(includeTotal ? { total: "1" } : {}) }, undefined, signal,
  );
export const fetchMyPredictions = (cursor?: string, signal?: AbortSignal) =>
  request<{ predictions: SavedPrediction[]; nextCursor: string | null }>(
    { action: "mine", ...(cursor ? { cursor } : {}) },
    undefined,
    signal,
  );
export const fetchCommunityPredictions = (
  movieId: string,
  cursor?: string,
  signal?: AbortSignal,
) =>
  request<{ predictions: CommunityPrediction[]; nextCursor: string | null }>(
    { action: "community", movie: movieId, ...(cursor ? { cursor } : {}) },
    undefined,
    signal,
  );
export const submitPredictions = (
  requestId: string,
  predictions: PredictInput[],
  expectedUid?: string,
) =>
  request<{ results: PredictResult[]; replayed?: boolean }>(
    {},
    { action: "submit", requestId, predictions },
    undefined,
    true,
    expectedUid,
  );
export const configurePrediction = (fields: {
  movieId: string;
  opensAt: string;
  deadlineAt: string;
  firstShowAt: string;
  evidence: string;
  status: "open" | "paused";
}) => request<PredictRow>({}, { action: "configure", ...fields });

export const fetchOwnPredictions = (ids: string[], signal?: AbortSignal) =>
  request<{ predictions: SavedPrediction[] }>(
    { action: "own", movies: ids.join(",") },
    undefined,
    signal,
  );

export const deletePredictAccountData = () =>
  request<{ deleted: boolean }>({}, { action: "delete-account-data" });
