import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  lazy,
  Suspense,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, LockKeyhole, RefreshCw, Send } from "lucide-react";
import { useAuth } from "../AuthProvider";
import { useRouteVisible } from "../RouteVisibility";
import { PredictionCard } from "./PredictionCard";
import { usePredictionAverages } from "./usePredictionAverages";
import { PredictManage } from "./PredictManage";
import { Modal, ModalContent } from "../ui";
import {
  discoverPredictions,
  fetchPredictMovie,
  fetchOwnPredictions,
  fetchMyPredictions,
  submitPredictions,
  PredictRequestError,
} from "../../services/predictService";
import {
  blankPrediction,
  completePrediction,
  createPredictIntent,
  getPredictDraftSnapshot,
  subscribePredictDraft,
  updatePredictDraft,
  persistPredictDraftNow,
  predictIntentCurrent,
  type MovieDraft,
  type PredictIntent,
} from "../../utils/predictDraft";
import {
  PREDICT_HOME,
  formatPrediction,
  predictionPath,
  indiaPredictionTime,
} from "../../utils/predict.js";
import { haptic } from "../../utils/haptics";
import {
  predictEvent,
  markPredictParticipant,
} from "../../utils/predictAnalytics";
import { FilmPoster } from "../FilmPoster";
import type {
  PredictRow,
  SavedPrediction,
  PredictResult,
} from "../../types/predict";
import "../../src/styles/predict.css";
const EMPTY_DRAFT = blankPrediction();
const PredictionShareSheet = lazy(() => import('./PredictionShareSheet'));
const activeRequests = new Map<string, ReturnType<typeof submitPredictions>>();
function send(intent: PredictIntent, uid: string) {
  let work = activeRequests.get(intent.id);
  if (!work) {
    work = submitPredictions(intent.id, intent.predictions, uid).finally(() =>
      activeRequests.delete(intent.id),
    );
    activeRequests.set(intent.id, work);
  }
  return work;
}
const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Predictions are temporarily unavailable. Your draft is preserved.";
export default function PredictExperience({
  movieId,
  view = "discovery",
  active = true,
}: {
  movieId?: string;
  view?: "discovery" | "detail" | "mine" | "manage";
  active?: boolean;
}) {
  const { user, loading: authLoading } = useAuth(),
    routeVisible = useRouteVisible(),
    visible = routeVisible && active,
    navigate = useNavigate(),
    location = useLocation();
  const draft = useSyncExternalStore(
    subscribePredictDraft,
    getPredictDraftSnapshot,
  );
  const initialIntent = useRef(draft.intent?.id);
  const leftForAuth = useRef(false);
  const [rows, setRows] = useState<PredictRow[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [stale, setStale] = useState(false);
  const [ownership, setOwnership] = useState<{
      uid: string | null;
      entries: Record<string, SavedPrediction>;
    }>({ uid: null, entries: {} }),
    [ownError, setOwnError] = useState("");
  const saved = ownership.uid === user?.id ? ownership.entries : {};
  const [busy, setBusy] = useState(false),
    [message, setMessageState] = useState(""),
    [now, setNow] = useState(Date.now());
  const [successNotice, setSuccessNotice] = useState(false);
  const [sharing, setSharing] = useState<{ owner: string; prediction: SavedPrediction; username: string } | null>(null);
  const sharePrediction = useCallback((prediction: SavedPrediction) => {
    if (user) setSharing({ owner: user.id, prediction, username: user.username });
  }, [user?.id, user?.username]);
  useEffect(() => { if (!visible || sharing && sharing.owner !== user?.id) setSharing(null); }, [visible, user?.id, sharing?.owner]);
  const setMessage = useCallback((text: string, success = false) => {
    setMessageState(text);
    setSuccessNotice(success);
  }, []);
  const [authChoiceOpen, setAuthChoiceOpen] = useState(false),
    [reauthRequired, setReauthRequired] = useState(false);
  const authDestination = useRef<"/login" | "/signup" | null>(null);
  const authMovies = useRef<string[] | undefined>(undefined);
  const reducedMotion = useReducedMotion();
  const closeAuthChoice = () => {
    authDestination.current = null;
    authMovies.current = undefined;
    setAuthChoiceOpen(false);
    updatePredictDraft((current) => ({ ...current, intent: null }), true);
  };
  const handled = useRef(new Set<string>()),
    clickLock = useRef(false),
    dataAt = useRef(0),
    editedRoute = useRef("");
  const [myEntries, setMyEntries] = useState<SavedPrediction[]>([]),
    [myOwner, setMyOwner] = useState<string | null>(null),
    [myCursor, setMyCursor] = useState<string | null>(null),
    [myLoading, setMyLoading] = useState(false);
  const myRequest = useRef(false),
    myController = useRef<AbortController | null>(null);
  const rowIds = rows.map((row) => row.movie.movieId).join(",");
  const { averages, counts, totalPredictions } = usePredictionAverages(rowIds, visible && (view === "discovery" || view === "detail"),
    rows.map(row => `${row.movie.movieId}:${saved[row.movie.movieId]?.version || 0}`).join(","), view === "discovery");
  const rankedRows = view === 'discovery'
    ? [...rows].sort((a, b) =>
      (counts[b.movie.movieId] ?? b.predictionCount ?? 0) - (counts[a.movie.movieId] ?? a.predictionCount ?? 0) ||
      (a.rank || 0) - (b.rank || 0)).map((row, index) => ({ ...row, rank: index + 1 }))
    : rows;
  useEffect(() => {
    if (!visible) {
      leftForAuth.current = true;
      return;
    }
    if (authLoading) return;
    const returnedFromAuth = leftForAuth.current;
    leftForAuth.current = false;
    if (draft.intent?.state !== "pending") return;
    if (!draft.intent.awaitingAuth && (user || draft.intent.owner !== null))
      return;
    // Browser Back is also auth cancellation. A newly created Submit intent
    // on this mounted page stays armed; returning as a guest disarms it.
    if (returnedFromAuth || initialIntent.current === draft.intent.id) {
      updatePredictDraft((current) => ({ ...current, intent: null }), true);
      initialIntent.current = undefined;
      leftForAuth.current = false;
      setMessage("Sign-in canceled. Your prediction draft is still here.");
    }
  }, [
    visible,
    authLoading,
    user?.id,
    draft.intent?.id,
    draft.intent?.awaitingAuth,
  ]);
  useEffect(() => {
    if (!visible || view === "mine") return;
    if (dataAt.current > Date.now() - 60000 && rows.length && !retry) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const load = movieId
      ? fetchPredictMovie(movieId, controller.signal).then((row) => ({
          movies: [row],
          status: "available",
        }))
      : discoverPredictions(controller.signal);
    load
      .then((data) => {
        if (controller.signal.aborted) return;
        setRows(data.movies);
        setStale(data.status === "stale");
        dataAt.current = Date.now();
        setLoading(false);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(errorText(error));
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [visible, movieId, view, retry]);
  useEffect(() => {
    if (!visible || view !== "discovery") return;
    predictEvent(
      "prediction_tab_viewed",
      { authenticated: !!user, entry_source: "box_office" },
      location.key,
    );
  }, [visible, view, location.key]);
  useEffect(() => {
    const points = rows
      .flatMap((row) => [
        Date.parse(row.challenge.deadlineAt || ""),
        Date.parse(row.challenge.opensAt || ""),
      ])
      .filter((value) => value > Date.now());
    const timer = setTimeout(
      () => setNow(Date.now()),
      points.length ? Math.min(...points) - Date.now() + 25 : 60000,
    );
    return () => clearTimeout(timer);
  }, [rows, now]);
  useEffect(() => {
    if (!user) {
      setOwnError("");
      setReauthRequired(false);
      return;
    }
    if (!visible || authLoading || !user || !rowIds || busy) return;
    const controller = new AbortController();
    setOwnError("");
    fetchOwnPredictions(rowIds.split(","), controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setReauthRequired(false);
          setOwnership({
            uid: user.id,
            entries: Object.fromEntries(
              data.predictions.map((entry) => [entry.movieId, entry]),
            ),
          });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setOwnError(errorText(error));
          setReauthRequired(
            error instanceof PredictRequestError && error.status === 401,
          );
        }
      });
    return () => controller.abort();
  }, [visible, authLoading, user?.id, rowIds, retry, busy]);
  const updateMovie = useCallback((id: string, patch: Partial<MovieDraft>) => {
    updatePredictDraft((current) => ({
      ...current,
      intent: current.intent?.state === "pending" ? null : current.intent,
      movies: {
        ...current.movies,
        [id]: { ...(current.movies[id] || blankPrediction()), ...patch },
      },
    }));
  }, []);
  const edit = useCallback((entry: SavedPrediction) => {
    updatePredictDraft((current) => ({
      ...current,
      intent: null,
      movies: {
        ...current.movies,
        [entry.movieId]: {
          openingLakh: entry.openingLakh,
          confirmed: true,
          verdict: entry.verdict,
          excluded: false,
          version: entry.version,
          editing: true,
        },
      },
    }));
  }, []);
  useEffect(() => {
    if (
      movieId &&
      new URLSearchParams(location.search).get("edit") === "1" &&
      saved[movieId] &&
      editedRoute.current !== movieId
    ) {
      editedRoute.current = movieId;
      if (!draft.movies[movieId]?.editing) edit(saved[movieId]);
    }
  }, [movieId, location.search, saved[movieId]?.version]);
  const loadMine = useCallback(
    async (cursor?: string) => {
      if (myRequest.current || !user) return;
      myRequest.current = true;
      setMyLoading(true);
      setError("");
      const controller = new AbortController();
      myController.current = controller;
      try {
        const data = await fetchMyPredictions(cursor, controller.signal);
        if (controller.signal.aborted) return;
        setMyEntries((previous) =>
          cursor
            ? [
                ...previous,
                ...data.predictions.filter(
                  (entry) =>
                    !previous.some((old) => old.movieId === entry.movieId),
                ),
              ]
            : data.predictions,
        );
        setMyCursor(data.nextCursor);
        setMyOwner(user.id);
      } catch (error) {
        if (!controller.signal.aborted) setError(errorText(error));
      } finally {
        myRequest.current = false;
        if (!controller.signal.aborted) setMyLoading(false);
      }
    },
    [user?.id],
  );
  useEffect(() => {
    setMyEntries([]);
    setMyCursor(null);
    if (view === "mine" && visible && user) void loadMine();
    return () => {
      myController.current?.abort();
      myRequest.current = false;
    };
  }, [view, visible, user?.id, retry]);
  useEffect(() => {
    const intent = draft.intent;
    if (
      !visible ||
      authLoading ||
      !user ||
      intent?.state !== "pending" ||
      intent.awaitingAuth ||
      (intent.owner && intent.owner !== user.id) ||
      handled.current.has(intent.id)
    )
      return;
    if (!predictIntentCurrent(intent)) {
      updatePredictDraft((current) => ({ ...current, intent: null }), true);
      setMessage(
        "Your submission request expired. Your draft is preserved; review it and tap Submit again.",
      );
      return;
    }
    handled.current.add(intent.id);
    clickLock.current = true;
    setBusy(true);
    setMessage("Saving your selected predictions…");
    const wasGuest = intent.owner === null;
    updatePredictDraft(
      (current) => ({
        ...current,
        intent:
          current.intent?.id === intent.id
            ? { ...current.intent, owner: user.id }
            : current.intent,
      }),
      true,
    );
    if (wasGuest)
      predictEvent(
        "prediction_auth_completed",
        { selected_count: intent.predictions.length, entry_source: "predict" },
        intent.id,
      );
    void send(intent, user.id)
      .then((result) => {
        const successful = result.results.filter(
            (row) => row.status === "saved" && row.prediction,
          ),
          failed = result.results.filter((row) => row.status !== "saved");
        setOwnership((previous) => ({
          uid: user.id,
          entries: {
            ...(previous.uid === user.id ? previous.entries : {}),
            ...Object.fromEntries(
              successful.map((row) => [row.movieId, row.prediction!]),
            ),
          },
        }));
        updatePredictDraft((current) => {
          if (current.intent?.id !== intent.id) return current;
          const movies = { ...current.movies };
          for (const row of successful) delete movies[row.movieId];
          return {
            ...current,
            movies,
            intent: { ...current.intent, state: "settled" },
          };
        }, true);
        if (successful.length) {
          haptic("success");
          markPredictParticipant(user.id);
        }
        setMessage(
          `${successful.length} ${successful.length === 1 ? "prediction" : "predictions"} saved.${failed.length ? " " + failed.map((row) => `${rows.find((item) => item.movie.movieId === row.movieId)?.movie.title || "A selected film"}: ${row.message}`).join(" ") : " Your submitted movies’ community lists are unlocked."}`,
          successful.length > 0 && failed.length === 0,
        );
        if (!result.replayed)
          for (const row of successful) {
            predictEvent(
              row.edited ? "prediction_edited" : "prediction_submitted",
              {
                movie_id: row.movieId,
                submission_result: "saved",
                selected_count: intent.predictions.length,
              },
              `${intent.id}:${row.movieId}`,
            );
            if (!row.edited)
              predictEvent(
                "prediction_list_unlocked",
                { movie_id: row.movieId },
                `${intent.id}:${row.movieId}`,
              );
          }
        // Read authoritative versions after an idempotent replay or a concurrent edit.
        void fetchOwnPredictions(intent.predictions.map((row) => row.movieId))
          .then((data) =>
            setOwnership((previous) =>
              previous.uid === user.id
                ? {
                    ...previous,
                    entries: {
                      ...previous.entries,
                      ...Object.fromEntries(
                        data.predictions.map((entry) => [entry.movieId, entry]),
                      ),
                    },
                  }
                : previous,
            ),
          )
          .catch(() => {});
        setRetry((value) => value + 1);
      })
      .catch((error) => {
        if (error instanceof PredictRequestError && error.status === 401) {
          setReauthRequired(true);
          setAuthChoiceOpen(true);
        }
        setMessage(
          errorText(error) +
            " Tap Submit to retry; your request is protected against duplicates.",
        );
      })
      .finally(() => {
        clickLock.current = false;
        setBusy(false);
      });
  }, [
    visible,
    authLoading,
    user?.id,
    draft.intent?.id,
    draft.intent?.owner,
    draft.intent?.state,
    draft.intent?.awaitingAuth,
    retry,
  ]);
  const ready = rows.filter((row) => {
    const item = draft.movies[row.movie.movieId],
      old = saved[row.movie.movieId];
    return (
      row.challenge.accepting &&
      (!row.challenge.deadlineAt ||
        Date.parse(row.challenge.deadlineAt) > now) &&
      completePrediction(item) &&
      !item.excluded &&
      (!old ||
        (item.editing &&
          (item.openingLakh !== old.openingLakh ||
            item.verdict !== old.verdict)))
    );
  });
  const savedCount = rows.filter((row) => !!saved[row.movie.movieId]).length;
  const submit = (destination?: "/login" | "/signup", movieIds?: string[]) => {
    const selected = movieIds
      ? ready.filter((row) => movieIds.includes(row.movie.movieId))
      : ready;
    if (clickLock.current || !selected.length || busy) return;
    authMovies.current = movieIds;
    if (!destination)
      predictEvent("prediction_submit_clicked", {
        selected_count: selected.length,
        authenticated: !!user,
        entry_source: view,
      });
    if ((!user || reauthRequired) && !destination) {
      setAuthChoiceOpen(true);
      return;
    }
    clickLock.current = true;
    setMessage("");
    const predictions = selected.map((row) => {
      const item = draft.movies[row.movie.movieId];
      return {
        movieId: row.movie.movieId,
        openingLakh: item.openingLakh,
        verdict: item.verdict!,
        version: saved[row.movie.movieId]?.version || 0,
      };
    });
    const existing = draft.intent;
    const intent =
      existing?.state === "pending" &&
      (!existing.owner || existing.owner === user?.id) &&
      JSON.stringify(existing.predictions) === JSON.stringify(predictions)
        ? existing
        : createPredictIntent(
            predictions,
            user?.id || null,
            location.pathname + location.search,
          );
    handled.current.delete(intent.id);
    updatePredictDraft(
      (current) => ({
        ...current,
        intent: { ...intent, awaitingAuth: !!destination },
      }),
      true,
    );
    if (destination) {
      if (!persistPredictDraftNow()) {
        clickLock.current = false;
        setMessage(
          "Browser storage is unavailable. Sign in first to keep this draft safe through authentication. Your current draft remains on this page.",
        );
        return;
      }
      predictEvent(
        "prediction_auth_started",
        { selected_count: predictions.length, entry_source: view },
        intent.id,
      );
      // The modal's history layer has finished closing before this navigation.
      clickLock.current = false;
      navigate(destination, { state: { from: intent.returnTo } });
    } else {
      clickLock.current = false;
      setRetry((value) => value + 1);
    }
  };
  const submitCurrent = useRef(submit);
  submitCurrent.current = submit;
  const saveMovie = useCallback(
    (id: string) => submitCurrent.current(undefined, [id]),
    [],
  );
  const signIn = () =>
    navigate("/login", {
      state: { from: location.pathname + location.search },
    });
  const viewsNavigation = (
    <nav className="predict-view-nav" aria-label="Prediction views">
      {view !== "discovery" && <Link to={PREDICT_HOME}>Top 5</Link>}
      <Link to="/box-office/predict/mine">My Predictions</Link>
      {user?.isAdmin && (
        <Link to="/box-office/predict/manage">Manage cutoffs</Link>
      )}
    </nav>
  );
  return (
    <div className="predict-experience">
      {sharing && sharing.owner === user?.id && visible && <Suspense fallback={<p role="status">Opening prediction share…</p>}>
        <PredictionShareSheet snapshot={sharing} onClose={() => setSharing(null)} />
      </Suspense>}
      <Modal
        isOpen={authChoiceOpen}
        onClose={closeAuthChoice}
        onAfterClose={() => {
          const destination = authDestination.current;
          authDestination.current = null;
          if (destination) submit(destination, authMovies.current);
        }}
        ariaLabel="Save your predictions"
        className="max-w-sm"
      >
        <ModalContent className="predict-auth-dialog" onClose={closeAuthChoice}>
          <LockKeyhole size={24} aria-hidden="true" />
          <h2>Save your predictions</h2>
          <p>
            To submit predictions and see other predictions, create an account
            or log in.
          </p>
          {reauthRequired && (
            <p>Your session needs a fresh login. Your selections are saved.</p>
          )}
          <button
            className="predict-primary"
            onClick={() => {
              authDestination.current = "/signup";
              setAuthChoiceOpen(false);
            }}
          >
            Create account
          </button>
          <button
            className="predict-secondary"
            onClick={() => {
              authDestination.current = "/login";
              setAuthChoiceOpen(false);
            }}
          >
            Log in
          </button>
        </ModalContent>
      </Modal>
      {view !== "discovery" && viewsNavigation}
      {view === "discovery" && (
        <header className="predict-intro">
          <p className="predict-eyebrow" title="Top 5 by saved prediction count">
            FILMEE PREDICT · MOST PREDICTED
          </p>
          <h2>Call the opening.</h2>
          <p>
            Predict the opening-day India net collection and final box-office
            verdict.
          </p>
          <p className="predict-total-summary" aria-label="Total predictions across all films">
            <strong>Total {totalPredictions?.toLocaleString('en-IN') ?? '—'}</strong>
            <span>predictions across all films</span>
          </p>
        </header>
      )}
      {stale && (
        <p className="predict-notice">
          Showing the latest verified BMS Tracker snapshot. Some interest
          updates are delayed.
        </p>
      )}
      {message && (
        <p
          className={successNotice ? "sr-only" : "predict-notice"}
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
      )}
      {draft.intent?.owner &&
        user &&
        draft.intent.owner !== user.id &&
        draft.intent.state === "pending" && (
          <p className="predict-notice">
            This pending submission belongs to another account. Review your
            draft and submit again for this account.
          </p>
        )}
      {error && (
        <div className="predict-error" role="alert">
          <p>{error}</p>
          <button
            className="predict-secondary"
            onClick={() => setRetry((value) => value + 1)}
          >
            <RefreshCw size={15} />
            Try again
          </button>
        </div>
      )}
      {view === "mine" ? (
        <section>
          <h2 className="predict-view-title">My Predictions</h2>
          <p className="predict-muted">
            Your saved calls stay here when the Top 5 changes.
          </p>
          {!user ? (
            <div className="predict-empty">
              <p>Sign in to revisit your saved predictions.</p>
              <button className="predict-primary" onClick={signIn}>
                Sign in
              </button>
            </div>
          ) : (
            <>
              {(myOwner === user.id ? myEntries : []).map((entry) => (
                <article
                  className="predict-card predict-my-card"
                  key={entry.movieId}
                >
                  <FilmPoster
                    src={
                      entry.movie.posterPath
                        ? `https://image.tmdb.org/t/p/w185${entry.movie.posterPath}`
                        : undefined
                    }
                    title={entry.movie.title}
                    className="predict-poster"
                    sizes="56px"
                    decorative
                  />
                  <div>
                    <h3>{entry.movie.title}</h3>
                    <strong>{formatPrediction(entry.openingLakh)}</strong>
                    <span
                      className="predict-verdict-chip"
                      data-verdict={entry.verdict}
                    >
                      {entry.verdict}
                    </span>
                    <p>
                      {entry.challenge?.accepting
                        ? "Saved · Edits open"
                        : "Prediction locked"}
                    </p>
                    {entry.challenge?.deadlineAt && (
                      <small>
                        {indiaPredictionTime(entry.challenge.deadlineAt)}
                      </small>
                    )}
                    <div className="predict-saved-actions">
                      <button type="button" aria-label={`Share my prediction for ${entry.movie.title}`} onClick={() => sharePrediction(entry)}><Send size={15} strokeWidth={1.8} aria-hidden="true" />Share prediction</button>
                      {entry.challenge?.accepting && (
                        <Link to={predictionPath(entry.movieId) + "?edit=1"}>
                          Edit prediction
                        </Link>
                      )}
                      <Link to={predictionPath(entry.movieId)}>
                        View community →
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
              {myLoading ? (
                <p role="status">Loading saved predictions…</p>
              ) : !myEntries.length && !error ? (
                <p className="predict-empty">
                  No saved predictions yet. Start with any movie in the Top 5.
                </p>
              ) : null}
              {myCursor && (
                <button
                  className="predict-secondary"
                  disabled={myLoading}
                  onClick={() => void loadMine(myCursor)}
                >
                  Load more
                </button>
              )}
            </>
          )}
        </section>
      ) : view === "manage" ? (
        user?.isAdmin ? (
          <PredictManage
            rows={rows}
            onSaved={() => setRetry((value) => value + 1)}
          />
        ) : (
          <p className="predict-empty">
            Filmee administrator access is required to configure verified
            cutoffs.
          </p>
        )
      ) : (
        <>
          {loading && !rows.length && (
            <div
              role="status"
              aria-label="Loading prediction movies"
              className="predict-skeletons"
            >
              {[0, 1, 2].map((item) => (
                <div
                  className="predict-card motion-safe:animate-pulse"
                  key={item}
                >
                  <span />
                  <i />
                  <i />
                </div>
              ))}
            </div>
          )}
          {!loading && !rows.length && !error && (
            <p className="predict-empty">
              No eligible upcoming films are available from BMS Tracker right
              now.
            </p>
          )}
          {ownError && (
            <p role="alert" className="predict-notice">
              {ownError}{" "}
              <button
                className="predict-text-button"
                onClick={() => setRetry((value) => value + 1)}
              >
                Retry saved predictions
              </button>
            </p>
          )}
          {rows.length > 0 && (
            <div className="predict-progress">
              <div>
                <h3>Your picks</h3>
                <span>
                  {savedCount} of {rows.length} saved
                </span>
              </div>
              <div
                className="predict-progress-track"
                role="progressbar"
                aria-label="Saved predictions"
                aria-valuemin={0}
                aria-valuemax={rows.length}
                aria-valuenow={savedCount}
              >
                <motion.span
                  initial={false}
                  animate={{ width: `${(savedCount / rows.length) * 100}%` }}
                  transition={{ duration: reducedMotion ? 0 : 0.24 }}
                />
              </div>
            </div>
          )}
          <div className="predict-cards">
            {rankedRows.map((row) => (
              <PredictionCard
                key={row.movie.movieId}
                row={row}
                draft={draft.movies[row.movie.movieId] || EMPTY_DRAFT}
                saved={saved[row.movie.movieId]}
                average={averages[row.movie.movieId]}
                predictionCount={counts[row.movie.movieId] ?? row.predictionCount}
                onChange={updateMovie}
                onEdit={edit}
                onSave={saveMovie}
                onShare={sharePrediction}
                saving={busy || authLoading}
                now={now}
                initiallyExpanded={view === "detail"}
              />
            ))}
          </div>
          {rows.length > 0 && (
            <div className="predict-submit-spacer">
              <div
                className="predict-submit"
                role="region"
                aria-label="Submit selected predictions"
              >
                <div className="predict-submit-heading">
                  <h2>Your predictions</h2>
                  <strong>
                    {savedCount}/{rows.length}
                  </strong>
                </div>
                <p className="predict-submit-count">
                  {savedCount === rows.length
                    ? "All predictions saved"
                    : `${rows.length - savedCount} more to complete`}
                </p>
                <p className="predict-submit-films sr-only">
                  {ready.length
                    ? ready.map((row) => row.movie.title).join(" · ")
                    : "Choose an amount and verdict for any film."}
                </p>
                <button
                  className="predict-primary predict-submit-button"
                  disabled={!ready.length || busy || authLoading}
                  onClick={() => submit()}
                >
                  {busy
                    ? "Saving…"
                    : `Submit ${ready.length || ""} ${ready.length === 1 ? "Prediction" : "Predictions"}`}
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
                {!user && (
                  <p className="predict-submit-auth sr-only">
                    <LockKeyhole size={14} aria-hidden="true" />
                    Sign in to save. Your choices stay with you.
                  </p>
                )}
              </div>
            </div>
          )}
          {view === "discovery" && viewsNavigation}
        </>
      )}
    </div>
  );
}
