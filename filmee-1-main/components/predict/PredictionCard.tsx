import React, { memo, useId, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useReducedMotion,
} from "framer-motion";
import {
  Check,
  CircleCheck,
  ChevronDown,
  LockKeyhole,
  Pencil,
  SlidersHorizontal,
  Send,
  UsersRound,
} from "lucide-react";
import { PredictionCommunity } from "./PredictionCommunity";
import { FilmPoster } from "../FilmPoster";
import {
  PREDICT_CONFIG,
  PREDICT_VERDICTS,
  boundedPrediction,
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
  PredictionAverage,
} from "../../types/predict";

interface Props {
  row: PredictRow;
  draft: MovieDraft;
  saved?: SavedPrediction;
  average?: PredictionAverage;
  predictionCount?: number;
  onChange: (id: string, patch: Partial<MovieDraft>) => void;
  onEdit: (prediction: SavedPrediction) => void;
  onSave: (id: string) => void;
  onShare: (prediction: SavedPrediction) => void;
  saving: boolean;
  now: number;
  initiallyExpanded?: boolean;
}
function Expansion({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  const present = useIsPresent(),
    reduced = useReducedMotion();
  return (
    <motion.div
      id={id}
      className="predict-expansion"
      inert={!present}
      initial={reduced ? false : { height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.24, ease: [0.25, 0.1, 0.25, 1] }}
    >
      <div className="predict-card-body">{children}</div>
    </motion.div>
  );
}
const ADJUSTMENTS = [-10, -1, 1, 10];
const PRESETS = [25, 50, 100, 150];
export const PredictionCard = memo(function PredictionCard({
  row,
  draft,
  saved,
  average,
  predictionCount,
  onChange,
  onEdit,
  onSave,
  onShare,
  saving,
  now,
  initiallyExpanded = false,
}: Props) {
  const instance = useId(),
    { movie, challenge } = row,
    id = movie.movieId;
  const sliderId = `predict-opening-${instance}`,
    reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(initiallyExpanded),
    [communityOpen, setCommunityOpen] = useState(false),
    [active, setActive] = useState(false),
    [adjustment, setAdjustment] = useState<number | null>(null);
  const milestone = useRef(Math.floor(draft.openingLakh / 5000));
  const latestAmount = useRef(draft.openingLakh);
  latestAmount.current = draft.openingLakh;
  const open =
      challenge.accepting &&
      (!challenge.deadlineAt || Date.parse(challenge.deadlineAt) > now),
    editing = draft.editing && !!saved,
    ready = completePrediction(draft);
  const preview = saved && !editing ? saved : draft.confirmed ? draft : null;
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
  const amount = (value: number, control: number | null = null) => {
    const nextValue = boundedPrediction(value);
    latestAmount.current = nextValue;
    setAdjustment(control);
    predictEvent("prediction_slider_interacted", { movie_id: id }, id);
    const next = Math.floor(nextValue / 5000);
    if (next !== milestone.current) {
      milestone.current = next;
      haptic("selection");
    }
    update({ openingLakh: nextValue, confirmed: true });
  };
  const selectVerdict = (verdict: PredictVerdict) => {
    if (draft.verdict === verdict) return;
    haptic("selection");
    predictEvent("prediction_verdict_selected", { movie_id: id, verdict });
    update({ verdict });
  };
  const number = formatPrediction(draft.openingLakh)
    .replace("₹", "")
    .replace(" Cr", "");
  return (
    <article
      className={`predict-card${saved ? " is-saved" : ""}`}
      aria-labelledby={`predict-title-${instance}`}
      data-predict-movie={id}
      data-expanded={expanded}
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
            setCommunityOpen(false);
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
            sizes="64px"
            decorative
          />
          <span className="predict-movie-copy">
            <span className="predict-rank">
              {row.rank
                ? `#${String(row.rank).padStart(2, "0")} · ${expanded ? "FILMEE PREDICT" : "PREDICTION"}`
                : "FILMEE PREDICT"}
              {saved && <CircleCheck size={11} aria-label="Saved" />}
            </span>
            <span
              className="predict-movie-title"
              role="heading"
              aria-level={2}
              id={`predict-title-${instance}`}
            >
              {movie.title}
            </span>
            <span className={`predict-row-figures${average ? " has-average" : ""}`}>
            <span className="predict-personal-figure">
            {preview && (!expanded || (saved && !editing)) ? (
              <span
                className="predict-row-price"
                aria-label={`${formatPrediction(preview.openingLakh)} opening`}
              >
                <strong>{formatPrediction(preview.openingLakh)}</strong>
                <small>Opening</small>
              </span>
            ) : (
              <span className="predict-row-summary">
                {expanded
                  ? "Opening day · India net"
                  : "Set your opening prediction"}
              </span>
            )}
            {preview?.verdict && (!expanded || (saved && !editing)) && (
              <span
                className="predict-row-verdict"
                data-saved={!!saved && !editing}
              >
                {preview.verdict} · {saved && !editing ? "Saved" : "Unsaved"}
              </span>
            )}
            {!open && !saved && (
              <span className="predict-row-closed">{challenge.reason}</span>
            )}
            </span>
            {average && average.predictionCount > 0 && (
              <span className="predict-average" aria-label={`Community average for ${movie.title}`}>
                <span>Community average</span>
                <strong>{formatPrediction(average.averageOpeningLakh)}</strong>
              </span>
            )}
            </span>
            <span className="predict-movie-total" aria-label={`Total predictions for ${movie.title}`}>
              Total {predictionCount?.toLocaleString('en-IN') ?? '—'}
            </span>
          </span>
          <ChevronDown
            className={`predict-chevron${expanded ? " is-expanded" : ""}`}
            size={18}
            aria-hidden="true"
          />
        </button>
      </header>
      {saved && (
        <div className="predict-card-actions">
        <button
          type="button"
          className="predict-community-trigger"
          aria-expanded={expanded && communityOpen}
          aria-controls={`predict-community-${instance}`}
          onClick={() => {
            haptic("selection");
            const show = !expanded || !communityOpen;
            setCommunityOpen(show);
            setExpanded(show);
          }}
        >
          <span>
            <UsersRound size={15} aria-hidden="true" />
            {expanded && communityOpen
              ? "Hide predictions"
              : "View others’ predictions"}
          </span>
          <ChevronDown
            size={15}
            className={expanded && communityOpen ? "is-expanded" : ""}
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          className="predict-share-trigger"
          aria-label={`Share my prediction for ${movie.title}`}
          title="Share prediction"
          onClick={() => { haptic("selection"); onShare(saved); }}
        >
          <Send size={16} strokeWidth={1.8} aria-hidden="true" />
          <span>Share prediction</span>
        </button>
        </div>
      )}
      <AnimatePresence initial={false}>
        {expanded && (
          <Expansion key="prediction-controls" id={`predict-body-${instance}`}>
            {saved && communityOpen ? (
              <div
                className="predict-community-panel"
                id={`predict-community-${instance}`}
              >
                <PredictionCommunity movieId={id} title={movie.title} />
              </div>
            ) : saved && !editing ? (
              <div className="predict-saved">
                <span className="predict-eyebrow">
                  <Check size={14} aria-hidden="true" />
                  YOUR PREDICTION
                </span>
                <strong>{formatPrediction(saved.openingLakh)}</strong>
                <p>Opening day · India net</p>
                <span
                  className="predict-verdict-chip"
                  data-verdict={saved.verdict}
                >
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
                </div>
              </div>
            ) : (
              <>
                <div className="predict-amount-heading">
                  <label htmlFor={sliderId}>Opening-day prediction</label>
                  <SlidersHorizontal size={17} aria-hidden="true" />
                  <p>Estimate the India net opening collection.</p>
                </div>
                <button
                  type="button"
                  className="predict-amount-panel"
                  aria-label={`Use ${formatPrediction(draft.openingLakh)} as my estimate`}
                  onClick={() => {
                    haptic("selection");
                    update({ confirmed: true });
                  }}
                >
                  <output
                    className="predict-amount"
                    htmlFor={sliderId}
                    data-active={active}
                    aria-label={formatPrediction(draft.openingLakh)}
                  >
                    <span
                      className="predict-amount-currency"
                      aria-hidden="true"
                    >
                      ₹
                    </span>
                    <motion.span
                      key={draft.openingLakh}
                      className="predict-amount-number"
                      initial={reduced ? false : { y: 2, opacity: 0.82 }}
                      animate={{ y: 0, opacity: 1 }}
                      transition={{ duration: 0.2 }}
                    >
                      {number}
                    </motion.span>
                    <span className="predict-amount-unit" aria-hidden="true">
                      Cr
                    </span>
                  </output>
                  <p>Your opening-day estimate</p>
                  <span className="predict-panel-brand">FILMEE PREDICT</span>
                </button>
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
                    onLostPointerCapture={() => setActive(false)}
                    onBlur={() => setActive(false)}
                  />
                </div>
                <div className="predict-slider-labels" aria-hidden="true">
                  <span>₹1 Cr</span>
                  <span>Drag to predict</span>
                  <span>₹300 Cr</span>
                </div>
                <div
                  className="predict-fine-tune"
                  role="group"
                  aria-label="Fine tune opening prediction"
                >
                  {ADJUSTMENTS.map((delta, index) => (
                    <React.Fragment key={delta}>
                      {index === 2 && (
                        <span className="predict-fine-label">
                          Fine
                          <br />
                          tune
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`${delta < 0 ? "Decrease" : "Increase"} opening prediction by ${Math.abs(delta)} crore`}
                        aria-pressed={adjustment === delta}
                        disabled={
                          delta < 0
                            ? draft.openingLakh <= PREDICT_CONFIG.minLakh
                            : draft.openingLakh >= PREDICT_CONFIG.maxLakh
                        }
                        onClick={() => {
                          haptic("selection");
                          amount(latestAmount.current + delta * 100, delta);
                        }}
                      >
                        <span aria-hidden="true">{delta < 0 ? "−" : "+"}</span>
                        {Math.abs(delta)}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
                <div className="predict-presets">
                  <p>Quick estimates</p>
                  <div role="group" aria-label="Quick opening estimates">
                    {PRESETS.map((value) => (
                      <button
                        type="button"
                        key={value}
                        aria-label={`Set opening prediction to ${value} crore`}
                        aria-pressed={
                          draft.confirmed && draft.openingLakh === value * 100
                        }
                        onClick={() => {
                          haptic("selection");
                          amount(value * 100);
                        }}
                      >
                        ₹{value} Cr
                      </button>
                    ))}
                  </div>
                </div>
                <fieldset className="predict-verdicts">
                  <legend id={`predict-verdict-label-${instance}`}>
                    Final box-office verdict
                  </legend>
                  <p className="predict-verdict-help">
                    Predict the outcome after its theatrical run.
                  </p>
                  <div
                    className="predict-verdict-row"
                    role="radiogroup"
                    aria-labelledby={`predict-verdict-label-${instance}`}
                  >
                    {PREDICT_VERDICTS.map((verdict, index) => (
                      <button
                        type="button"
                        role="radio"
                        key={verdict}
                        aria-checked={draft.verdict === verdict}
                        tabIndex={
                          draft.verdict
                            ? draft.verdict === verdict
                              ? 0
                              : -1
                            : index === 0
                              ? 0
                              : -1
                        }
                        data-verdict={verdict}
                        data-selected={draft.verdict === verdict}
                        title={
                          verdict === "ATBB" ? "All-Time Blockbuster" : verdict
                        }
                        aria-description={
                          verdict === "ATBB"
                            ? "All-Time Blockbuster"
                            : undefined
                        }
                        onClick={() => selectVerdict(verdict as PredictVerdict)}
                        onKeyDown={(event) => {
                          const direction =
                            event.key === "ArrowRight" ||
                            event.key === "ArrowDown"
                              ? 1
                              : event.key === "ArrowLeft" ||
                                  event.key === "ArrowUp"
                                ? -1
                                : 0;
                          if (
                            !direction &&
                            event.key !== "Home" &&
                            event.key !== "End"
                          )
                            return;
                          event.preventDefault();
                          const next =
                            event.key === "Home"
                              ? 0
                              : event.key === "End"
                                ? PREDICT_VERDICTS.length - 1
                                : (index +
                                    direction +
                                    PREDICT_VERDICTS.length) %
                                  PREDICT_VERDICTS.length;
                          event.currentTarget.parentElement
                            ?.querySelectorAll<HTMLButtonElement>(
                              '[role="radio"]',
                            )
                            [next]?.focus({ preventScroll: true });
                          selectVerdict(
                            PREDICT_VERDICTS[next] as PredictVerdict,
                          );
                        }}
                      >
                        {verdict}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div className="predict-card-completion">
                  {ready ? (
                    <label className="predict-selection">
                      <input
                        type="checkbox"
                        aria-label={
                          draft.excluded
                            ? "Keep as draft"
                            : "Include in submission"
                        }
                        checked={!draft.excluded}
                        onChange={(event) => {
                          haptic("selection");
                          update({ excluded: !event.target.checked });
                        }}
                      />
                      <span>
                        {draft.excluded
                          ? "Keep as draft"
                          : "Include in submission"}
                      </span>
                    </label>
                  ) : (
                    <span className="sr-only">
                      {draft.confirmed
                        ? "Choose a final verdict."
                        : "Choose or confirm an amount and verdict."}
                    </span>
                  )}
                  <button
                    type="button"
                    className="predict-primary predict-save-button"
                    disabled={!ready || draft.excluded || !open || saving}
                    aria-label={`Save ${movie.title} prediction`}
                    onClick={() => onSave(id)}
                  >
                    <Check size={17} aria-hidden="true" />
                    {saving ? "Saving…" : "Save prediction"}
                  </button>
                </div>
              </>
            )}
            <div className={`predict-card-meta${open ? " sr-only" : ""}`}>
              <p className="predict-release">
                {movie.releaseDate ? `Releases ${release}` : release}
              </p>
              <p className="predict-deadline">
                {challenge.deadlineAt
                  ? `${open ? "Closes" : "Cutoff"} ${indiaPredictionTime(challenge.deadlineAt)}`
                  : challenge.reason}
                {!open ? " · Not accepting submissions" : ""}
              </p>
            </div>
            {!saved && (
              <p className="predict-lock-teaser sr-only">
                <LockKeyhole size={13} aria-hidden="true" />
                <span>
                  Submit your prediction to unlock this movie’s community
                  forecast.
                </span>
              </p>
            )}
          </Expansion>
        )}
      </AnimatePresence>
    </article>
  );
});
