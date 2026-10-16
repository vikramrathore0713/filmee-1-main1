import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ImageWithFallback } from "../ImageWithFallback";
import { fetchCommunityPredictions } from "../../services/predictService";
import { formatPrediction } from "../../utils/predict.js";
import { predictEvent } from "../../utils/predictAnalytics";
import type { CommunityPrediction } from "../../types/predict";
export function PredictionCommunity({
  movieId,
  title,
}: {
  movieId: string;
  title: string;
}) {
  const headingId = useId();
  const [rows, setRows] = useState<CommunityPrediction[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const lock = useRef(false),
    controller = useRef<AbortController | null>(null);
  const load = async (after?: string) => {
    if (lock.current) return;
    lock.current = true;
    setLoading(true);
    setError("");
    const request = new AbortController();
    controller.current = request;
    try {
      const data = await fetchCommunityPredictions(
        movieId,
        after,
        request.signal,
      );
      if (request.signal.aborted) return;
      setRows((previous) =>
        after
          ? [
              ...previous,
              ...data.predictions.filter(
                (row) => !previous.some((old) => old.id === row.id),
              ),
            ]
          : data.predictions,
      );
      setCursor(data.nextCursor);
      predictEvent("prediction_list_viewed", { movie_id: movieId }, movieId);
    } catch (error) {
      if (!request.signal.aborted)
        setError(
          error instanceof Error
            ? error.message
            : "Unable to load predictions.",
        );
    } finally {
      if (controller.current === request) {
        lock.current = false;
        setLoading(false);
      }
    }
  };
  useEffect(() => {
    void load();
    return () => {
      controller.current?.abort();
      lock.current = false;
    };
  }, [movieId]);
  return (
    <section className="predict-community" aria-labelledby={headingId}>
      <h2 id={headingId}>Community Predictions — {title}</h2>
      <p className="predict-muted">
        Opening-day India net amounts · lifetime verdicts. Most recent first. An
        edited prediction keeps its original submission date.
      </p>
      {rows.length > 0 && (
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                className="predict-person"
                to={`/profile/${encodeURIComponent(row.username)}`}
              >
                <ImageWithFallback
                  src={row.avatar || "/filmee-mark.svg"}
                  alt=""
                  className="predict-avatar"
                />
                <span>
                  <strong>{row.displayName}</strong>
                  <small>
                    @{row.username}
                    {row.edited ? " · Edited" : ""}
                  </small>
                </span>
              </Link>
              <div className="predict-community-value">
                <strong>{formatPrediction(row.openingLakh)}</strong>
                <span
                  className="predict-verdict-chip"
                  data-verdict={row.verdict}
                >
                  {row.verdict}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!loading && !rows.length && !error && (
        <p className="predict-empty">
          You’re among the first here. Public participants will appear as they
          submit.
        </p>
      )}
      {loading && <p role="status">Loading predictions…</p>}
      {error && <p role="alert">{error}</p>}
      {(cursor || error) && (
        <button
          className="predict-secondary"
          disabled={loading}
          onClick={() => void load(cursor || undefined)}
        >
          {error ? "Try again" : "Load more predictions"}
        </button>
      )}
    </section>
  );
}
