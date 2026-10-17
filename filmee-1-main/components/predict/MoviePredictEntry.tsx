import "../../src/styles/predict.css";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../AuthProvider";
import { useRouteVisible } from "../RouteVisibility";
import {
  fetchOwnPredictions,
  fetchPredictMovie,
} from "../../services/predictService";
import { formatPrediction, predictionPath } from "../../utils/predict.js";
import type { PredictRow, SavedPrediction } from "../../types/predict";
export function MoviePredictEntry({ movieId }: { movieId: string }) {
  const { user } = useAuth(),
    visible = useRouteVisible();
  const [data, setData] = useState<{
    id: string;
    row: PredictRow;
    own?: SavedPrediction;
    uid?: string;
  } | null>(null);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    void Promise.all([
      fetchPredictMovie(movieId, controller.signal),
      user
        ? fetchOwnPredictions([movieId], controller.signal)
        : Promise.resolve({ predictions: [] }),
    ])
      .then(([row, own]) => {
        if (!controller.signal.aborted)
          setData({ id: movieId, row, own: own.predictions[0], uid: user?.id });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [movieId, user?.id, visible]);
  if (
    data?.id !== movieId ||
    !(data.row.challenge.accepting || (data.own && data.uid === user?.id))
  )
    return null;
  const own = data.uid === user?.id ? data.own : undefined;
  return (
    <Link to={predictionPath(movieId)} className="movie-predict-entry">
      <span>FILMEE PREDICT</span>
      <strong>
        {own
          ? `${formatPrediction(own.openingLakh)} · ${own.verdict}`
          : `How much will ${data.row.movie.title} open at?`}
      </strong>
      <small>
        {own
          ? "View your saved call and community predictions →"
          : "Predict opening day + final verdict →"}
      </small>
    </Link>
  );
}
