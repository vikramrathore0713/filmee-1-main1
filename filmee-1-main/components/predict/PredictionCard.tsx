import React, { memo, useId, useRef, useState } from "react";
import { Check, ChevronDown, LockKeyhole, Pencil } from "lucide-react";
import { PredictionCommunity } from "./PredictionCommunity";
import { FilmPoster } from "../FilmPoster";
import {
  PREDICT_CONFIG,
  PREDICT_VERDICTS,
  formatPrediction,
  indiaPredictionTime,
} from "../../utils/predict.js";
import { completePrediction, type MovieDraft } from "../../utils/predictDraft";
import { haptic } from "../../utils/haptics";
import { predictEvent } from "../../utils/predictAnalytics";
import type {
  PredictRow,
  SavedPrediction,
  PredictVerdict,
} from "../../types/predict";
interface Props {
  row: PredictRow;
  draft: MovieDraft;
  saved?: SavedPrediction;
  onChange: (id: string, patch: Partial<MovieDraft>) => void;
  onEdit: (prediction: SavedPrediction) => void;
  now: number;
  initiallyExpanded?: boolean;
}
export const PredictionCard = memo(function PredictionCard({
  row,
  draft,
  saved,
  onChange,
  onEdit,
  now,
  initiallyExpanded = false,
}: Props) {
  const instance = useId();
  const { movie, challenge } = row,
    id = movie.movieId,
    sliderId = `predict-opening-${instance}`;
  const [expanded, setExpanded] = useState(initiallyExpanded),
    [communityOpen, setCommunityOpen] = useState(false);
  const [active, setActive] = useState(false),
    milestone = useRef(Math.floor(draft.openingLakh / 5000));
  const open =
    challenge.accepting &&
    (!challenge.deadlineAt || Date.parse(challenge.deadlineAt) > now);
  const editing = draft.editing && !!saved;
  const ready = completePrediction(draft);
  const update = (patch: Partial<MovieDraft>) => {
    const next = { ...draft, ...patch };
    onChange(id, patch);
    if (!ready && completePrediction(next))
      predictEvent("prediction_movie_completed", { movie_id: id }, id);
  };
  const amount = (value: number) => {
    predictEvent("prediction_slider_interacted", { movie_id: id }, id);
    const next = Math.floor(value / 5000);
    if (next !== milestone.current) {
      milestone.current = next;
      haptic("selection");
    }
    update({ openingLakh: value, confirmed: true });
  };
  return (
    <article
      className={`predict-card${ready && !draft.excluded ? " is-ready" : ""}`}
      aria-labelledby={`predict-title-${instance}`}
      data-predict-movie={id}
    >
      <header className="predict-card-header">
        <button
          type="button"
          className="predict-row-toggle"
          aria-label={`Predict ${movie.title}`}
          aria-expanded={expanded}
          aria-controls={`predict-body-${instance}`}
          onClick={() => {
            haptic("selection");
            setExpanded((value) => !value);
          }}
        >
          <FilmPoster
            src={
              movie.posterPath
                ? `https://image.tmdb.org/t/p/w185${movie.posterPath}`
                : undefined
            }
            title={movie.title}
            className="predict-poster"
            sizes="56px"
            decorative
          />
          <span className="predict-movie-copy">
            <span className="predict-rank">
              {row.rank ? `#${row.rank} · BMS TRACKER` : "FILMEE PREDICT"}
            </span>
            <span
              className="predict-movie-title"
              role="heading"
              aria-level={2}
              id={`predict-title-${instance}`}
            >
              {movie.title}
            </span>
            <span className="predict-release">
              {movie.releaseDate
                ? new Date(
                    movie.releaseDate + "T12:00:00+05:30",
                  ).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    timeZone: "Asia/Kolkata",
                  })
                : "Release date to be announced"}
            </span>
            <span className="predict-row-summary">
              {saved
                ? `${formatPrediction(saved.openingLakh)} · ${saved.verdict}`
                : ready
                  ? `${formatPrediction(draft.openingLakh)} · ${draft.verdict}`
                  : "Opening day + lifetime verdict"}
            </span>
          </span>
          <span className="predict-row-end">
            <span className={`predict-status${open ? " is-open" : ""}`}>
              {saved ? "Saved" : open ? "Open" : "Draft only"}
            </span>
            <ChevronDown
              size={17}
              aria-hidden="true"
              className={expanded ? "is-expanded" : ""}
            />
          </span>
        </button>
      </header>
      <div
        className="predict-card-body"
        id={`predict-body-${instance}`}
        hidden={!expanded}
      >
        {saved && !editing ? (
          <div className="predict-saved">
            <span className="predict-eyebrow">
              <Check size={14} aria-hidden="true" />
              Your prediction
            </span>
            <strong>{formatPrediction(saved.openingLakh)}</strong>
            <p>Opening day · India net</p>
            <span className="predict-verdict-chip" data-verdict={saved.verdict}>
              {saved.verdict}
            </span>
            <p>
              {open ? "Submitted successfully." : "Prediction locked"}
              {saved.editCount > 0 ? " · Edited" : ""}
            </p>
            <div className="predict-saved-actions">
              {open && (
                <button
                  type="button"
                  onClick={() => {
                    haptic("selection");
                    onEdit(saved);
                  }}
                >
                  <Pencil size={14} aria-hidden="true" />
                  Edit prediction
                </button>
              )}
              <button
                type="button"
                aria-expanded={communityOpen}
                aria-controls={`predict-community-${instance}`}
                onClick={() => setCommunityOpen((value) => !value)}
              >
                {communityOpen ? "Hide Predictions" : "View Predictions"}
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="predict-amount-heading">
              <label htmlFor={sliderId}>Opening Day — India Net</label>
              <span>₹ crore</span>
            </div>
            <output
              className="predict-amount"
              htmlFor={sliderId}
              data-active={active}
            >
              {formatPrediction(draft.openingLakh)}
            </output>
            <div
              className="predict-slider"
              data-active={active}
              style={
                {
                  "--predict-progress": `${((draft.openingLakh - PREDICT_CONFIG.minLakh) / (PREDICT_CONFIG.maxLakh - PREDICT_CONFIG.minLakh)) * 100}%`,
                } as React.CSSProperties
              }
            >
              <span className="predict-slider-track" aria-hidden="true" />
              <input
                id={sliderId}
                type="range"
                aria-label={`Opening day India net for ${movie.title}`}
                aria-valuetext={formatPrediction(draft.openingLakh)}
                min={PREDICT_CONFIG.minLakh}
                max={PREDICT_CONFIG.maxLakh}
                step={PREDICT_CONFIG.stepLakh}
                value={draft.openingLakh}
                onChange={(event) => amount(Number(event.target.value))}
                onPointerDown={() => {
                  setActive(true);
                  haptic("lightImpact");
                }}
                onPointerUp={() => setActive(false)}
                onPointerCancel={() => setActive(false)}
                onBlur={() => setActive(false)}
              />
            </div>
            <div className="predict-slider-labels" aria-hidden="true">
              <span>{formatPrediction(PREDICT_CONFIG.minLakh)}</span>
              <span>
                {formatPrediction(
                  Math.round(PREDICT_CONFIG.maxLakh / 200) * 100,
                )}
              </span>
              <span>{formatPrediction(PREDICT_CONFIG.maxLakh)}</span>
            </div>
            {!draft.confirmed ? (
              <button
                className="predict-confirm-amount"
                type="button"
                onClick={() => {
                  haptic("selection");
                  update({ confirmed: true });
                }}
              >
                Use {formatPrediction(draft.openingLakh)} as my opening
                prediction
              </button>
            ) : (
              <p className="predict-confirmed">
                <Check size={13} aria-hidden="true" />
                Opening amount chosen
              </p>
            )}
            <fieldset className="predict-verdicts">
              <legend>Final Verdict — Lifetime</legend>
              <div className="predict-verdict-row">
                {PREDICT_VERDICTS.map((verdict) => (
                  <label
                    key={verdict}
                    data-verdict={verdict}
                    data-selected={draft.verdict === verdict}
                    title={
                      verdict === "ATBB" ? "All-Time Blockbuster" : verdict
                    }
                  >
                    <input
                      type="radio"
                      name={`verdict-${instance}`}
                      value={verdict}
                      checked={draft.verdict === verdict}
                      onChange={() => {
                        haptic("selection");
                        predictEvent("prediction_verdict_selected", {
                          movie_id: id,
                          verdict,
                        });
                        update({ verdict: verdict as PredictVerdict });
                      }}
                    />
                    <span>{verdict}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="predict-atbb-note">
              Full theatrical run · ATBB means All-Time Blockbuster
            </p>
            {ready ? (
              <label className="predict-selection">
                <input
                  type="checkbox"
                  checked={!draft.excluded}
                  onChange={(event) => {
                    haptic("selection");
                    update({ excluded: !event.target.checked });
                  }}
                />
                <span>
                  {draft.excluded ? "Keep as draft" : "Include in submission"}
                </span>
              </label>
            ) : (
              <p className="predict-draft-help">
                {draft.confirmed
                  ? "Choose a final verdict to complete this prediction."
                  : draft.verdict
                    ? "Choose or confirm an opening amount to complete this prediction."
                    : "Choose an opening amount and final verdict. Only completed films are submitted."}
              </p>
            )}
            <p className="predict-deadline">
              {challenge.deadlineAt
                ? `${open ? "Closes" : "Cutoff"} ${indiaPredictionTime(challenge.deadlineAt)}`
                : challenge.reason}
              {!open ? " · Not accepting submissions" : ""}
            </p>
            {!saved && (
              <div className="predict-lock-teaser">
                <LockKeyhole size={15} aria-hidden="true" />
                <div>
                  <strong>See what other fans predicted</strong>
                  <p>
                    Submit your prediction to unlock this movie’s community
                    forecast.
                  </p>
                </div>
              </div>
            )}
          </>
        )}
        {saved && communityOpen && (
          <div id={`predict-community-${instance}`}>
            <PredictionCommunity movieId={id} title={movie.title} />
          </div>
        )}
      </div>
    </article>
  );
});
