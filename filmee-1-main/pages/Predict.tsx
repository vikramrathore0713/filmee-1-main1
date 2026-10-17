import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import PredictExperience from "../components/predict/PredictExperience";
import { PREDICT_HOME } from "../utils/predict.js";
export default function Predict() {
  const { movieId } = useParams(),
    location = useLocation();
  const view = location.pathname.endsWith("/mine")
    ? "mine"
    : location.pathname.endsWith("/manage")
      ? "manage"
      : "detail";
  return (
    <main className="predict-page app-content-inset">
      <header className="predict-page-header">
        <Link to={PREDICT_HOME} aria-label="Back to Predictions">
          <ArrowLeft size={21} />
        </Link>
        <h1>FILMEE PREDICT</h1>
      </header>
      <PredictExperience
        movieId={view === "detail" ? movieId : undefined}
        view={view}
      />
    </main>
  );
}
