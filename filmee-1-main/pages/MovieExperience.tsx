import React, { useEffect, useRef, useState } from 'react';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import { AlertCircle, ArrowLeft, Projector } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { FilmPoster } from '../components/FilmPoster';
import { Button } from '../components/ui';
import { WeeklyPresentationDetails } from '../components/WeeklyPresentationDetails';
import { getWeeklyExperienceMovie } from '../services/experienceService';
import type { WeeklyExperienceMovie } from '../types/experience';
import { formatCalendarDate } from '../utils/dateUtils';

export default function MovieExperience() {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const [movie, setMovie] = useState<WeeklyExperienceMovie | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);
    const loaded = useRef({ id, ready: false });
    useNetworkRevalidation(() => setRetryCount(count => count + 1));

    useEffect(() => {
        const controller = new AbortController();
        if (loaded.current.id !== id) {
            loaded.current = {id, ready: false};
            setMovie(null);
        }
        setLoading(!loaded.current.ready);
        setError(false);
        void getWeeklyExperienceMovie(id, controller.signal)
            .then((experienceMovie) => {
                if (!controller.signal.aborted) { loaded.current.ready = true; setMovie(experienceMovie); }
            })
            .catch((loadError) => {
                if (!controller.signal.aborted && loadError?.name !== 'AbortError') setError(!loaded.current.ready);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [id, retryCount]);

    return (
        <div className="min-h-dvh bg-[color:var(--cinema-canvas,#08080a)] text-[color:var(--cinema-ink,#f4efe7)]">
            <header className="sticky top-0 z-40 border-b border-[color:var(--cinema-rule,rgba(255,255,255,0.07))] bg-[color:var(--cinema-canvas,#08080a)]/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
                <div className="mx-auto flex min-h-16 max-w-4xl items-center gap-3 px-3 py-2 sm:px-6">
                    <button type="button" onClick={() => navigate(-1)} aria-label="Go back" className="pressable grid h-11 w-11 place-items-center rounded-[10px] text-[color:var(--cinema-secondary,#aaa5af)] hover:bg-muted hover:text-[color:var(--cinema-ink,#f4efe7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bda]"><ArrowLeft className="h-5 w-5" /></button>
                    <Projector className="h-5 w-5 text-[color:var(--cinema-accent,#b8a2e3)]" aria-hidden="true" />
                    <span className="truncate text-sm font-extrabold">Theatrical Experience</span>
                </div>
            </header>

            <main id="main-content" tabIndex={-1} className="mx-auto max-w-4xl px-4 pb-[var(--app-content-bottom)] pt-6 outline-none sm:px-7 sm:pt-9">
                {loading ? (
                    <div aria-label="Loading theatrical experience" className="space-y-5"><div className="h-32 animate-pulse rounded-2xl bg-[color:var(--cinema-skeleton,rgba(255,255,255,0.055))]" /><div className="h-72 animate-pulse rounded-2xl bg-[color:var(--cinema-skeleton,rgba(255,255,255,0.055))]" /></div>
                ) : error ? (
                    <section className="rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-8 text-center" role="alert">
                        <AlertCircle className="mx-auto h-8 w-8 text-red-500" aria-hidden="true" />
                        <h1 className="mt-3 text-xl font-bold">Experience details are unavailable</h1>
                        <Button variant="outline" onClick={() => setRetryCount((count) => count + 1)} className="mt-5">Retry</Button>
                    </section>
                ) : !movie ? (
                    <section className="rounded-2xl border border-dashed border-[color:var(--cinema-rule,rgba(255,255,255,0.1))] bg-white/[0.025] px-6 py-12 text-center">
                        <Projector className="mx-auto h-9 w-9 text-[color:var(--cinema-meta,#85818d)]" aria-hidden="true" />
                        <h1 className="mt-4 text-xl font-black">Presentation details unavailable</h1>
                        <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[color:var(--cinema-secondary,#aaa5af)]">This movie is not in this week’s verified Experience guide. Filmee will not guess its theatrical presentation.</p>
                        <Button variant="outline" onClick={() => navigate('/experience')} className="mt-5">Browse this week’s Experience</Button>
                    </section>
                ) : (
                    <>
                        <section className="flex items-center gap-4 border-b border-[color:var(--cinema-rule,rgba(255,255,255,0.08))] pb-6">
                            <FilmPoster src={movie.poster} title={movie.title} className="w-16 shrink-0 rounded-xl border-[color:var(--cinema-rule,rgba(255,255,255,0.09))] sm:w-[4.7rem]" />
                            <div className="min-w-0">
                                <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[color:var(--cinema-accent,#b8a2e3)]">Experience guide</p>
                                <h1 className="mt-1 text-2xl font-black tracking-[-0.035em] sm:text-4xl">{movie.title}</h1>
                                {movie.releaseDate ? <p className="mt-1.5 text-xs font-medium text-[color:var(--cinema-meta,#85818d)]">{formatCalendarDate(movie.releaseDate)}</p> : null}
                            </div>
                        </section>
                        <section aria-label={`${movie.title} verified theatrical presentation`} className="max-w-xl pb-8">
                            <WeeklyPresentationDetails movie={movie} />
                        </section>
                    </>
                )}
            </main>
        </div>
    );
}
