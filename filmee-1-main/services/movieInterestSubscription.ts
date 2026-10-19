import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../src/firebase';

export interface MovieInterestState { count: number; interested: boolean }

/** Live view of the existing user_movies relationship, never a second counter.
 * Single-field queries reuse the public reads and indexes used by mockDb. */
export function subscribeMovieInterests(
    movieIds: string[], viewerId: string | undefined,
    publish: (states: Record<string, MovieInterestState>) => void,
    onError: (error: Error) => void,
): () => void {
    const ids = [...new Set(movieIds.map(String))];
    if (!ids.length) { publish({}); return () => {}; }
    const chunks = Array.from({ length: Math.ceil(ids.length / 30) }, (_, i) => ids.slice(i * 30, i * 30 + 30));
    const results = new Map<number, Record<string, MovieInterestState>>();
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
            if (results.size === chunks.length) publish(Object.assign({}, ...results.values()));
        }, onError,
    ));
    return () => stops.forEach(stop => stop());
}
