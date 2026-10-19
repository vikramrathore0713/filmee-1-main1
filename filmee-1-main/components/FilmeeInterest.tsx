import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LockKeyhole, TrendingUp } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { useRouteVisible } from './RouteVisibility';
import { FilmPoster } from './FilmPoster';
import { MovieInterestButton } from './movie-details/MovieInterestButton';
import { createMovieInterestBurst, MovieInterestTicket, type MovieInterestBurst } from './movie-details/MovieInterestTicket';
import { Modal, ModalContent } from './ui';
import { discoverPredictions } from '../services/predictService';
import type { BmsTrackerData } from '../services/bmsTrackerService';
import type { PredictMovie } from '../types/predict';
import type { Movie } from '../types';
import { useFilmeeInterest } from '../hooks/useFilmeeInterest';
import { filmeeInterestMovies } from '../utils/filmeeInterest';
import { beginInterestIntent, cancelInterestIntent, INTEREST_RETURN, takeInterestIntent } from '../utils/interestIntent';
import { haptic } from '../utils/haptics';
import '../src/styles/filmee-interest.css';

export function FilmeeInterest({ tracker, trackerLoading, trackerError, query, retryTracker }: {
    tracker: BmsTrackerData | null; trackerLoading: boolean; trackerError: boolean; query: string; retryTracker: () => void;
}) {
    const { user, loading: authLoading } = useAuth(), visible = useRouteVisible(), navigate = useNavigate();
    const [predictions, setPredictions] = useState<PredictMovie[]>([]), [loading, setLoading] = useState(true);
    const [sourceError, setSourceError] = useState(false), [retry, setRetry] = useState(0);
    const [authMovie, setAuthMovie] = useState<Movie | null>(null), [authOpen, setAuthOpen] = useState(false);
    const destination = useRef<'/login' | '/signup' | null>(null);
    const [resumed, setResumed] = useState<{ owner: string; movie: Movie } | null>(null);
    const handledResume = useRef(false);
    const panelRef = useRef<HTMLElement>(null);
    const [actionRevisions, setActionRevisions] = useState<Record<string, number>>({});
    const [burst, setBurst] = useState<MovieInterestBurst | null>(null);
    const [feedback, setFeedback] = useState('');
    const sequence = useRef(0), feedbackGeneration = useRef(0);
    const clearBurst = useCallback(() => setBurst(null), []);
    useLayoutEffect(() => {
        // A save acknowledged after leaving or changing accounts cannot animate
        // into a different screen, including when this route is retained.
        setBurst(null); setFeedback('');
        return () => { ++feedbackGeneration.current; };
    }, [visible, user?.id]);
    useEffect(() => {
        if (!feedback) return;
        const timer = window.setTimeout(() => setFeedback(''), 2600);
        return () => window.clearTimeout(timer);
    }, [feedback]);
    const movies = useMemo(() => filmeeInterestMovies(tracker?.movies || [], predictions, tracker?.windowDays), [tracker, predictions]);
    // Keep the intended canonical ID subscribed even if rankings change during login.
    const interest = useFilmeeInterest([...movies.map(movie => movie.id), ...(resumed?.owner === user?.id && resumed ? [resumed.movie.id] : [])], user?.id, visible);
    const saveWithFeedback = async (movie: Movie, interested: boolean, origin: Element | null) => {
        const revision = ++sequence.current, generation = feedbackGeneration.current;
        setActionRevisions(previous => ({ ...previous, [movie.id]: revision }));
        clearBurst(); setFeedback(''); haptic('lightImpact');
        const saved = await interest.save(movie, interested);
        if (!saved || generation !== feedbackGeneration.current || revision !== sequence.current || !visible) return;
        setFeedback(interested ? 'Added to your interests' : 'Removed from your interests');
        if (interested && origin) setBurst(createMovieInterestBurst(origin, revision));
    };
    useEffect(() => {
        if (!visible) return;
        const controller = new AbortController(); setLoading(true);
        discoverPredictions(controller.signal).then(result => {
            if (!controller.signal.aborted) { setPredictions(result.movies.map(row => row.movie)); setSourceError(false); }
        }).catch(() => { if (!controller.signal.aborted) setSourceError(true); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [visible, retry]);
    useEffect(() => {
        if (!visible || authLoading) return;
        if (!user) { cancelInterestIntent(); setResumed(null); return; }
        const movie = takeInterestIntent(user.id);
        if (movie) { handledResume.current = false; setResumed({ owner: user.id, movie }); }
        else setResumed(previous => previous?.owner === user.id ? previous : null);
    }, [visible, authLoading, user?.id]);
    useEffect(() => {
        const movie = resumed?.movie;
        if (!movie || resumed?.owner !== user?.id || handledResume.current || interest.loading || !visible || !user || !interest.states[movie.id]) return;
        handledResume.current = true;
        // Explicitly set true. A pre-existing selection must never be toggled off.
        if (!interest.states[movie.id].interested) void saveWithFeedback(movie, true,
            panelRef.current?.querySelector(`[data-filmee-movie="${movie.id}"] button`) || null);
    }, [resumed, interest.loading, interest.states, visible, user?.id]);
    const closeAuth = () => { destination.current = null; setAuthOpen(false); cancelInterestIntent(); };
    const act = (movie: Movie, origin: HTMLButtonElement) => {
        if (authLoading || interest.pending[movie.id] !== undefined) return;
        if (!user) { setAuthMovie(movie); setAuthOpen(true); return; }
        const state = interest.states[movie.id];
        if (!state) return;
        void saveWithFeedback(movie, !state.interested, origin);
    };
    const ranked = movies.slice().sort((a, b) => (interest.states[b.id]?.count || 0) - (interest.states[a.id]?.count || 0)
        || (a.release_date || '9999').localeCompare(b.release_date || '9999') || a.id.localeCompare(b.id));
    const filtered = ranked.filter(movie => movie.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    const busy = loading || trackerLoading && !tracker;
    const retryAll = () => { setRetry(n => n + 1); interest.retry(); retryTracker(); };
    return <section ref={panelRef} id="filmee-interest-panel" role="tabpanel" aria-labelledby="interest-tab-filmee" className="filmee-interest" aria-busy={busy || interest.loading}>
        <div className="filmee-interest-intro"><p>The movies FILMEE fans are most excited for.</p><TrendingUp size={20} aria-hidden="true" /></div>
        {(sourceError || trackerError) && <p className="filmee-interest-notice" role="status">Some upcoming movies could not load. <button onClick={retryAll}>Try again</button></p>}
        {interest.error && <p className="filmee-interest-notice" role="alert">{interest.error} <button onClick={interest.retry}>Retry</button></p>}
        {(!movies.length && busy || movies.length > 0 && interest.loading && !interest.error) ? <div className="filmee-interest-loading" role="status">Loading FILMEE interest…</div>
            : interest.loading && interest.error ? <div className="bms-tracker-state" role="status">FILMEE interest is temporarily unavailable.</div>
            : !movies.length ? <div className="bms-tracker-state" role="status">{sourceError || trackerError ? 'Upcoming movies are temporarily unavailable.' : 'No upcoming movies yet. Check back soon.'}</div>
            : !filtered.length ? <div className="bms-tracker-state" role="status">No upcoming movies match your search.</div>
            : <ol className="filmee-interest-list">{filtered.map(movie => {
                const state = interest.states[movie.id], rank = ranked.indexOf(movie) + 1;
                const selected = state?.interested === true, pending = interest.pending[movie.id] !== undefined;
                return <li key={movie.id} className="filmee-interest-card" data-filmee-movie={movie.id}>
                    <Link className="filmee-interest-movie" to={`/movie/${movie.id}`}>
                        <FilmPoster src={movie.poster} title={movie.title} className="filmee-interest-poster" sizes="80px" decorative eager={rank < 3} />
                        <span className="filmee-interest-copy">
                            <span className="filmee-interest-rank">#{rank}{rank === 1 && state && state.count > 0 ? ' · MOST ANTICIPATED' : ''}</span>
                            <span className="filmee-interest-title">{movie.title}</span>
                            {movie.release_date && <span className="filmee-interest-release">{new Date(movie.release_date + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</span>}
                            <span className="filmee-interest-count"><strong>{state ? state.count.toLocaleString('en-IN') : '—'}</strong> {state?.count === 1 ? 'fan interested' : 'fans interested'}</span>
                        </span>
                    </Link>
                    <MovieInterestButton className="filmee-interest-button" count={state?.count || 0} interested={selected}
                        idleLabel="Mark as Interested" showCount={false}
                        ariaLabel={`${selected ? 'Remove interest in' : 'Mark as interested in'} ${movie.title}`}
                        actionRevision={actionRevisions[movie.id] || 0} pending={pending}
                        disabled={authLoading || !state} onClick={event => act(movie, event.currentTarget)} />
                </li>;
            })}</ol>}
        {visible && burst && <MovieInterestTicket key={burst.id} burst={burst} onComplete={clearBurst} />}
        {visible && feedback && <div className="pointer-events-none fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-[var(--z-toast)] -translate-x-1/2 px-4" role="status" aria-live="polite">
            <div className="whitespace-nowrap rounded-full border border-border bg-foreground px-4 py-2.5 text-sm font-bold text-background shadow-2xl">{feedback}</div>
        </div>}
        <Modal isOpen={authOpen} onClose={closeAuth} onAfterClose={() => {
            const target = destination.current; destination.current = null;
            if (target && authMovie) { beginInterestIntent(authMovie); navigate(target, { state: { returnTo: INTEREST_RETURN } }); }
        }} ariaLabel="Save your interest" className="max-w-sm">
            <ModalContent className="filmee-interest-auth" onClose={closeAuth}>
                <LockKeyhole size={24} aria-hidden="true" /><h2>Save your interest</h2>
                <p>Create an account or log in to mark {authMovie?.title || 'this movie'} as Interested. We’ll save it when you’re signed in.</p>
                <button className="filmee-interest-auth-primary" onClick={() => { destination.current = '/signup'; setAuthOpen(false); }}>Create account</button>
                <button className="filmee-interest-auth-secondary" onClick={() => { destination.current = '/login'; setAuthOpen(false); }}>Log in</button>
            </ModalContent>
        </Modal>
    </section>;
}
