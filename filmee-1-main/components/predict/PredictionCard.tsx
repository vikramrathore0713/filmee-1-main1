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
  const instance = useId(),
    { movie, challenge } = row,
    id = movie.movieId,
    sliderId = `predict-opening-${instance}`;
  const [expanded, setExpanded] = useState(initiallyExpanded),
    [communityOpen, setCommunityOpen] = useState(false),
    [active, setActive] = useState(false);
  const milestone = useRef(Math.floor(draft.openingLakh / 5000));
  const open =
      challenge.accepting &&
      (!challenge.deadlineAt || Date.parse(challenge.deadlineAt) > now),
    editing = draft.editing && !!saved,
    ready = completePrediction(draft);
  const preview = saved && !editing ? saved : ready ? draft : null;
  const release = movie.releaseDate
    ? new Date(movie.releaseDate + "T12:00:00+05:30").toLocaleDateString(
        "en-IN",
        {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "Asia/Kolkata",
        },
      )
    : "Release date to be announced";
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
      className={`predict-card${(ready && !draft.excluded) || saved ? " is-ready" : ""}`}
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
              {row.rank ? `#${row.rank} · PREDICTION` : "FILMEE PREDICT"}
            </span>
            <span
              className="predict-movie-title"
              role="heading"
              aria-level={2}
              id={`predict-title-${instance}`}
            >
              {movie.title}
            </span>
            <span className="predict-row-summary">
              {preview
                ? `${formatPrediction(preview.openingLakh)} opening`
                : "Opening day · India net"}
            </span>
            {preview?.verdict && (
              <span
                className="predict-row-verdict"
                data-verdict={preview.verdict}
              >
                {preview.verdict}
                {saved && !editing ? " · Saved" : ""}
              </span>
            )}
            {!open && !saved && (
              <span className="predict-row-closed">{challenge.reason}</span>
            )}
          </span>
          <ChevronDown
            className={`predict-chevron${expanded ? " is-expanded" : ""}`}
            size={18}
            aria-hidden="true"
          />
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
              YOUR PREDICTION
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
              <label htmlFor={sliderId}>Opening-day prediction</label>
              <p>
                India net collection ·{" "}
                {formatPrediction(PREDICT_CONFIG.minLakh).replace(" Cr", "")}–
                {formatPrediction(PREDICT_CONFIG.maxLakh).replace("₹", "")}
              </p>
            </div>
            <output
              className="predict-amount"
              htmlFor={sliderId}
              data-active={active}
            >
              {formatPrediction(draft.openingLakh)}
            </output>
            <div className="predict-amount-caption">
              {draft.confirmed ? (
                <span>Your selected opening-day estimate</span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    haptic("selection");
                    update({ confirmed: true });
                  }}
                >
                  Use {formatPrediction(draft.openingLakh)} as my estimate
                </button>
              )}
            </div>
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
              <span>{formatPrediction(PREDICT_CONFIG.maxLakh)}</span>
            </div>
            <fieldset className="predict-verdicts">
              <legend>Final box-office verdict</legend>
              <p className="predict-verdict-help">
                Predict the result after the full theatrical run.
              </p>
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
                      aria-description={
                        verdict === "ATBB" ? "All-Time Blockbuster" : undefined
                      }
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
            <div className="predict-card-completion">
              {ready ? (
                <label className="predict-selection">
                  <input
                    type="checkbox"
                    aria-label={
                      draft.excluded ? "Keep as draft" : "Include in submission"
                    }
                    checked={!draft.excluded}
                    onChange={(event) => {
                      haptic("selection");
                      update({ excluded: !event.target.checked });
                    }}
                  />
                  <span>
                    {draft.excluded ? "Keep as draft" : "Ready to submit"}
                  </span>
                </label>
              ) : (
                <p className="predict-draft-help">
                  {draft.confirmed
                    ? "Choose a final verdict."
                    : draft.verdict
                      ? "Choose or confirm an amount."
                      : "Choose an amount and verdict."}
                </p>
              )}
              <button
                className="predict-done"
                type="button"
                disabled={!ready}
                aria-label={`Done with ${movie.title} prediction`}
                onClick={() => {
                  haptic("selection");
                  setExpanded(false);
                }}
              >
                Done <Check size={13} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
        <p className="predict-release">
          {movie.releaseDate ? `Releases ${release}` : release}
        </p>
        <p className="predict-deadline">
          {challenge.deadlineAt
            ? `${open ? "Closes" : "Cutoff"} ${indiaPredictionTime(challenge.deadlineAt)}`
            : challenge.reason}
          {!open ? " · Not accepting submissions" : ""}
        </p>
        {!saved && (
          <p className="predict-lock-teaser">
            <LockKeyhole size={13} aria-hidden="true" />
            <span>
              Submit your prediction to unlock this movie’s community forecast.
            </span>
          </p>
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
