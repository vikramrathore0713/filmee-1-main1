import { readLocalStorage, writeLocalStorage } from "./browserStorage";
import { loadAnalytics } from "../src/firebase";
type PredictEvent =
  | "prediction_tab_viewed"
  | "prediction_slider_interacted"
  | "prediction_verdict_selected"
  | "prediction_movie_completed"
  | "prediction_submit_clicked"
  | "prediction_auth_started"
  | "prediction_auth_completed"
  | "prediction_submitted"
  | "prediction_list_unlocked"
  | "prediction_list_viewed"
  | "prediction_edited"
  | "prediction_followup_review_published"
  | "prediction_followup_discussion_published";
const sent = new Set<string>();
export function predictEvent(
  name: PredictEvent,
  properties: Record<string, string | number | boolean> = {},
  dedupe?: string,
) {
  const key = dedupe ? `${name}:${dedupe}` : null;
  if (key && sent.has(key)) return;
  if (key) sent.add(key);
  if (!import.meta.env.PROD || navigator.onLine === false) return;
  void (async () => {
    try {
      const analytics = await loadAnalytics();
      if (analytics) {
        const { logEvent } = await import("firebase/analytics");
        logEvent(analytics, name, properties);
      }
    } catch {
      /* Analytics never blocks prediction interaction. */
    }
  })();
}

export function markPredictParticipant(uid: string) {
  writeLocalStorage(`filmee:predict:participant:${uid}`, String(Date.now()));
}
export function predictFollowup(
  kind: "review" | "discussion",
  uid: string,
  postId: string,
) {
  const since = Number(readLocalStorage(`filmee:predict:participant:${uid}`));
  if (!since || Date.now() - since > 30 * 86400000) return;
  predictEvent(
    kind === "review"
      ? "prediction_followup_review_published"
      : "prediction_followup_discussion_published",
    { entry_source: "post_publication" },
    postId,
  );
}
