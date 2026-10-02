import { useEffect, useRef, useState } from 'react';
import { mockDb } from '../mockDb';
import type { Movie } from '../types';
import type { LibraryStatus } from '../services/movieLibraryService';

export function useMovieLibraryStatus(movieId: string | undefined, userId: string | undefined, active = true) {
    const [status, setStatus] = useState<LibraryStatus>(null);
    const [message, setMessage] = useState('');
    const sessionRef = useRef({ status: null as LibraryStatus, confirmed: null as LibraryStatus, revision: 0, confirmedRevision: 0 });

    useEffect(() => {
        const session = { status: null as LibraryStatus, confirmed: null as LibraryStatus, revision: 0, confirmedRevision: 0 };
        sessionRef.current = session;
        setStatus(null);
        setMessage('');
        if (movieId && userId && active) {
            void mockDb.getUserMovieStatus(movieId).then(value => {
                if (sessionRef.current !== session || session.revision) return;
                session.status = session.confirmed = value;
                setStatus(value);
            }).catch(() => undefined);
        }
        return () => {
            if (sessionRef.current === session) sessionRef.current = { ...session };
        };
    }, [movieId, userId, active]);

    const toggle = async (movie: Movie, requested: Exclude<LibraryStatus, null>) => {
        const session = sessionRef.current;
        const next = session.status === requested ? null : requested;
        const revision = ++session.revision;
        session.status = next;
        setStatus(next);
        setMessage('');
        try {
            await mockDb.setUserMovieStatus(movie, next);
            if (sessionRef.current !== session) return;
            if (revision > session.confirmedRevision) {
                session.confirmed = next;
                session.confirmedRevision = revision;
            }
            if (session.revision !== revision) return;
            setMessage(next === 'watched' ? 'Marked as watched' : next === 'watchlist' ? 'Added to watchlist' : 'Removed from your films');
        } catch (error) {
            if (sessionRef.current !== session || session.revision !== revision) return;
            console.error('Failed to update movie status', error);
            // Recover the database's baseline when a click preceded the initial
            // lookup, rather than incorrectly rolling an existing film to null.
            const confirmed = await mockDb.getUserMovieStatus(String(movie.id)).catch(() => session.confirmed);
            if (sessionRef.current !== session || session.revision !== revision) return;
            session.confirmed = confirmed;
            session.status = session.confirmed;
            setStatus(session.confirmed);
            setMessage('That change could not be saved. Please try again.');
        }
    };

    return { status, message, toggle };
}
