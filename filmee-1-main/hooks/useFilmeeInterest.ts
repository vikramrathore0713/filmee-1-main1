import { useEffect, useRef, useState } from 'react';
import { mockDb } from '../mockDb';
import { subscribeMovieInterests, type MovieInterestState } from '../services/movieInterestSubscription';
import type { Movie } from '../types';

export function useFilmeeInterest(ids: string[], uid: string | undefined, enabled: boolean) {
    const key = [...new Set(ids)].sort().join(','), owner = uid || '';
    const [snapshot, setSnapshot] = useState<{ key: string; owner: string; states: Record<string, MovieInterestState> } | null>(null);
    const [pending, setPending] = useState<Record<string, boolean>>({});
    const [error, setError] = useState(''), [retry, setRetry] = useState(0);
    const locks = useRef(new Map<string, boolean>()), generation = useRef(0);
    const current = useRef({ owner, key, enabled });
    current.current = { owner, key, enabled };
    const matching = snapshot?.key === key && snapshot.owner === owner;
    const states = matching ? snapshot.states : {};
    useEffect(() => {
        const version = ++generation.current;
        locks.current.clear(); setPending({}); setError('');
        if (!enabled) return;
        const timeout = setTimeout(() => {
            if (generation.current === version) setError('FILMEE interest could not load. Check your connection and try again.');
        }, 12000);
        const stop = subscribeMovieInterests(key ? key.split(',') : [], uid, next => {
            if (generation.current !== version) return;
            clearTimeout(timeout);
            setSnapshot({ key, owner, states: next }); setError('');
        }, () => { clearTimeout(timeout); if (generation.current === version) setError('FILMEE interest could not update. Please try again.'); });
        return () => { ++generation.current; clearTimeout(timeout); stop(); };
    }, [key, owner, enabled, retry]);
    // Overlay a pending desired state only when it differs from Firestore's local
    // snapshot; the same write must never increment the displayed count twice.
    const displayed = Object.fromEntries(Object.entries(states).map(([id, state]) => {
        const desired = pending[id];
        return [id, desired === undefined ? state : {
            ...state,
            interested: desired, count: Math.max(0, state.count + (desired === state.interested ? 0 : desired ? 1 : -1)),
        }];
    }));
    const save = async (movie: Movie, interested: boolean): Promise<boolean> => {
        if (!uid || !enabled || locks.current.has(movie.id) || mockDb.currentUser?.id !== uid) return false;
        const version = generation.current;
        locks.current.set(movie.id, interested);
        setPending(previous => ({ ...previous, [movie.id]: interested })); setError('');
        try {
            await mockDb.setMovieInterest(movie, interested);
            return true;
        } catch {
            if (generation.current === version && current.current.owner === owner)
                setError('That interest could not be saved. Please try again.');
            return false;
        } finally {
            if (generation.current === version && current.current.owner === owner) {
                locks.current.delete(movie.id);
                setPending(previous => { const next = { ...previous }; delete next[movie.id]; return next; });
            }
        }
    };
    return { states: displayed, loading: !matching, error, pending, save, retry: () => setRetry(n => n + 1) };
}
