import { useState } from "react";
import {
  configurePrediction,
  fetchPredictMovie,
} from "../../services/predictService";
import { indiaInputToISO, indiaPredictionTime } from "../../utils/predict.js";
import type { PredictRow } from "../../types/predict";
function CutoffForm({
  row,
  onSaved,
}: {
  row: PredictRow;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      await configurePrediction({
        movieId: row.movie.movieId,
        opensAt: indiaInputToISO(String(fields.get("opensAt"))),
        deadlineAt: indiaInputToISO(String(fields.get("deadlineAt"))),
        firstShowAt: indiaInputToISO(String(fields.get("firstShowAt"))),
        evidence: String(fields.get("evidence")),
        status: fields.get("status") as "open" | "paused",
      });
      setMessage("Verified cutoff saved.");
      onSaved();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to save cutoff.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="predict-card predict-cutoff-form" onSubmit={submit}>
      <h2>{row.movie.title}</h2>
      <p className="predict-muted">
        {row.challenge.deadlineAt
          ? `Current cutoff: ${indiaPredictionTime(row.challenge.deadlineAt)}`
          : "No verified cutoff configured"}
      </p>
      <p>
        All date and time fields below use Asia/Kolkata (IST). Verify the
        earliest public theatrical showing, including previews. Closed
        challenges cannot be reopened.
      </p>
      <label>
        Opens at (IST)
        <input name="opensAt" type="datetime-local" required />
      </label>
      <label>
        Submission cutoff (IST)
        <input name="deadlineAt" type="datetime-local" required />
      </label>
      <label>
        Earliest verified show (IST)
        <input name="firstShowAt" type="datetime-local" required />
      </label>
      <label>
        Verification source or editorial note
        <textarea
          name="evidence"
          minLength={10}
          maxLength={1000}
          required
          placeholder="Record the verified timing source, including premiere/previews."
        />
      </label>
      <label>
        Status
        <select name="status">
          <option value="open">Open when verified timing permits</option>
          <option value="paused">Paused</option>
        </select>
      </label>
      <button className="predict-primary" disabled={busy}>
        {busy ? "Saving…" : "Save verified cutoff"}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
export function PredictManage({
  rows,
  onSaved,
}: {
  rows: PredictRow[];
  onSaved: () => void;
}) {
  const [extra, setExtra] = useState<PredictRow | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const lookup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = String(new FormData(event.currentTarget).get("movieId"));
    setBusy(true);
    setError("");
    try {
      setExtra(await fetchPredictMovie(id));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Film unavailable.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <h2 className="predict-view-title">Manage prediction cutoffs</h2>
      <p className="predict-muted">
        Only existing Filmee administrators can save these settings. Confirmed
        release dates use the approved previous-day 11:59 PM IST cutoff.
        Override it earlier for previews; changed dates stay paused until
        reviewed.
      </p>
      <form className="predict-cutoff-form predict-card" onSubmit={lookup}>
        <label>
          Find a saved challenge by its TMDB movie ID
          <input
            name="movieId"
            inputMode="numeric"
            pattern="[1-9][0-9]{0,8}"
            required
            placeholder="Movie ID"
          />
        </label>
        <button className="predict-secondary" disabled={busy}>
          {busy ? "Finding…" : "Find film"}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
      {(extra && !rows.some((row) => row.movie.movieId === extra.movie.movieId)
        ? [extra, ...rows]
        : rows
      ).map((row) => (
        <CutoffForm key={row.movie.movieId} row={row} onSaved={onSaved} />
      ))}
    </div>
  );
}
