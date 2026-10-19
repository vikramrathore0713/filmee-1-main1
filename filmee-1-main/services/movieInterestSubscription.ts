import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../src/firebase';
import { predictionInterestCounts } from './predictionInterestCounts';

export interface MovieInterestState { count: number; interested: boolean; predictionCount?: number }

/** Existing interest marks plus the public saved-prediction count. Prediction
 * aggregates never select the manual button or create another relationship. */
export function subscribeMovieInterests(
    movieIds: string[], viewerId: string | undefined,
    publish: (states: Record<string, MovieInterestState>) => void,
    onError: (error: Error) => void,
): () => void {
    const ids = [...new Set(movieIds.map(String))];
    if (!ids.length) { publish({}); return () => {}; }
    const chunks = Array.from({ length: Math.ceil(ids.length / 30) }, (_, i) => ids.slice(i * 30, i * 30 + 30));
    const results = new Map<number, Record<string, MovieInterestState>>();
    let predictions: Record<string, number> | null = null, stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined, controller: AbortController | undefined;
    const emit = () => {
        if (stopped || !predictions || results.size !== chunks.length) return;
        const states: Record<string, MovieInterestState> = Object.assign({}, ...results.values());
        for (const id of ids) states[id] = { ...states[id], count: states[id].count + (predictions[id] || 0), predictionCount: predictions[id] || 0 };
        publish(states);
    };
    const refresh = async () => {
        clearTimeout(timer);
        if (stopped || document.hidden || controller) return;
        controller = new AbortController();
        try {
            const counts = await predictionInterestCounts(ids, controller.signal);
            if (!stopped && !controller.signal.aborted) { predictions = counts; emit(); }
        } catch (error) { if (!stopped && !controller.signal.aborted) onError(error as Error); }
        finally { controller = undefined; if (!stopped && !document.hidden) timer = setTimeout(refresh, 5000); }
    };
    const visibility = () => { if (document.hidden) { clearTimeout(timer); controller?.abort(); } else void refresh(); };
    void refresh();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', refresh); window.addEventListener('online', refresh);
    const stops = chunks.map((chunk, index) => onSnapshot(
        query(collection(db, 'user_movies'), where('movieId', 'in', chunk)),
        { includeMetadataChanges: true },
        snapshot => {
            // An empty local cache is not proof of zero public interest.
            if (snapshot.metadata?.fromCache && !snapshot.docs.length) return;
            const states = Object.fromEntries(chunk.map(id => [id, { count: 0, interested: false }]));
            const seen = new Set<string>();
            snapshot.docs.forEach(item => {
                const row = item.data(), id = String(row.movieId || '');
                if (row.status !== 'interested' || !states[id]) return;
                const owner = String(row.userId || item.id), key = `${id}:${owner}`;
                if (!seen.has(key)) { states[id].count++; seen.add(key); }
                if (owner === viewerId && item.id === `${viewerId}_${id}_interest`) states[id].interested = true;
            });
            results.set(index, states);
            emit();
        }, onError,
    ));
    return () => {
        stopped = true; clearTimeout(timer); controller?.abort(); stops.forEach(stop => stop());
        document.removeEventListener('visibilitychange', visibility);
        window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh);
    };
}
