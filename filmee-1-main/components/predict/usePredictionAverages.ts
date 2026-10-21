import { useEffect, useState } from "react";
import { fetchPredictionAverages } from "../../services/predictService";
import type { PredictionAverage } from "../../types/predict";

/** Public, current aggregates; independent of login and community permissions. */
export function usePredictionAverages(ids: string, active: boolean, savedRevision: string, includeTotal = false) {
  const [state, setState] = useState<{ ids: string; values: Record<string, PredictionAverage>; totalPredictions?: number }>(
    { ids: "", values: {} },
  );
  useEffect(() => {
    if (!active || !ids) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    const inForeground = () => document.visibilityState !== "hidden";
    const refresh = async () => {
      clearTimeout(timer);
      if (stopped || !inForeground() || controller) return;
      controller = new AbortController();
      try {
        const data = await fetchPredictionAverages(ids.split(","), controller.signal, includeTotal);
        if (!stopped) setState({ ids, totalPredictions: data.totalPredictions, values: Object.fromEntries(
          data.averages.map(row => [row.movieId, row]),
        ) });
      } catch {
        // Keep the last successful average during a transient connection error.
        // An outage never becomes a fabricated zero or blocks prediction entry.
      } finally {
        controller = undefined;
        if (!stopped && inForeground())
          timer = setTimeout(refresh, 5000);
      }
    };
    const visibility = () => {
      if (!inForeground()) {
        clearTimeout(timer);
        controller?.abort();
      } else void refresh();
    };
    void refresh();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [ids, active, savedRevision, includeTotal]);
  const current = state.ids === ids;
  return {
    averages: current ? state.values : {},
    counts: current ? Object.fromEntries(ids.split(',').map(id => [id, state.values[id]?.predictionCount || 0])) : {},
    totalPredictions: current ? state.totalPredictions : undefined,
  };
}
