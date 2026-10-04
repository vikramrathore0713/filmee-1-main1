import React, { useEffect, useRef, useState } from 'react';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Projector, RefreshCw, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { FilmPoster } from '../components/FilmPoster';
import { Button } from '../components/ui';
import { WeeklyPresentationDetails } from '../components/WeeklyPresentationDetails';
import { formatTheatricalWeekRange, getTheatricalWeek, getWeeklyExperienceCatalog } from '../services/experienceService';
import type { WeeklyExperienceCatalog, WeeklyExperienceMovie } from '../types/experience';

const initialWeek = getTheatricalWeek();

function ExperienceSkeleton() {
    return (
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4" aria-label="Loading this week's presentation guide">
            {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="min-w-0" aria-hidden="true">
                    <div className="aspect-[2/3] animate-pulse rounded-[14px] border border-[color:var(--cinema-rule,rgba(255,255,255,0.06))] bg-[color:var(--cinema-skeleton,rgba(255,255,255,0.055))]" />
                    <div className="mt-3 h-4 w-3/4 animate-pulse rounded bg-[color:var(--cinema-skeleton,rgba(255,255,255,0.055))]" />
                    <div className="mt-4 h-2.5 w-16 animate-pulse rounded bg-[color:var(--cinema-skeleton,rgba(255,255,255,0.045))]" />
                    <div className="mt-2 h-4 w-24 animate-pulse rounded bg-[color:var(--cinema-skeleton,rgba(255,255,255,0.055))]" />
                    <div className="mt-2 h-3 w-full animate-pulse rounded bg-[color:var(--cinema-skeleton,rgba(255,255,255,0.04))]" />
                </div>
            ))}
        </div>
    );
}

function ExperienceMovieCard({ movie, onOpen }: { movie: WeeklyExperienceMovie; onOpen: () => void }) {
    const reducedMotion = useReducedMotion();
    return (
        <motion.button
            type="button"
            onClick={onOpen}
            whileTap={reducedMotion ? undefined : { scale: 0.985, opacity: 0.92 }}
            transition={{ duration: 0.12 }}
            className="group min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bda] focus-visible:ring-offset-4 focus-visible:ring-offset-background"
            aria-label={`View presentation details for ${movie.title}`}
        >
            <FilmPoster
                src={movie.poster}
                title={movie.title}
                sizes="(max-width: 639px) calc(50vw - 1.5rem), (max-width: 1023px) 30vw, 240px"
                className="w-full rounded-[14px] border-[color:var(--cinema-rule,rgba(255,255,255,0.09))] bg-[color:var(--cinema-card,#151419)] transition-[border-color,opacity] duration-150 group-hover:border-[color:var(--cinema-rule,rgba(255,255,255,0.16))]"
                imageClassName="transition-opacity duration-150 group-active:opacity-90"
            />
            <span className="block px-0.5 pb-0.5 pt-3">
                <span className="line-clamp-2 min-h-10 text-[15px] font-bold leading-5 tracking-[-0.015em] text-[color:var(--cinema-ink,#f4efe7)] sm:text-base">{movie.title}</span>
                <span className="mt-2.5 block text-[9px] font-bold uppercase tracking-[0.15em] text-[color:var(--cinema-meta,#85818d)]">Best format</span>
                <span className="mt-0.5 block truncate text-sm font-bold leading-5 text-[color:var(--cinema-accent,#b8a2e3)]">{movie.recommendation.label}</span>
                <span className="mt-1 block truncate text-[11px] leading-4 text-[color:var(--cinema-meta,#77737e)]">{movie.dcpSummary}</span>
            </span>
        </motion.button>
    );
}

function PresentationSheet({ movie, onClose }: { movie: WeeklyExperienceMovie | null; onClose: () => void }) {
    const reducedMotion = useReducedMotion();
    return (
        <AnimatePresence>
            {movie ? (
                <Dialog static open onClose={onClose} className="fixed inset-0 z-[950]">
                    <motion.div
                        className="fixed inset-0 bg-black/72"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: reducedMotion ? 0 : 0.18 }}
                        aria-hidden="true"
                    />
                    <div className="fixed inset-0 flex items-end justify-center overflow-y-auto">
                        <DialogPanel className="w-full max-w-xl" data-testid="presentation-sheet">
                            <motion.div
                                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 56 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 56 }}
                                transition={reducedMotion ? { duration: 0.12 } : { type: 'spring', stiffness: 390, damping: 36 }}
                                className="relative w-full overflow-hidden rounded-t-[24px] border-x border-t border-[color:var(--cinema-rule,rgba(255,255,255,0.1))] bg-[color:var(--cinema-card,#121115)] text-[color:var(--cinema-ink,#f4efe7)] shadow-[0_-20px_70px_rgba(0,0,0,0.48)]"
                            >
                            <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-border" aria-hidden="true" />
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="Close presentation details"
                                className="pressable absolute right-2.5 top-3 grid h-11 w-11 place-items-center rounded-full text-[color:var(--cinema-secondary,#aaa5af)] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bda]"
                            >
                                <X className="h-[18px] w-[18px]" />
                            </button>

                            <div className="max-h-[min(78dvh,42rem)] overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 sm:px-6">
                                <DialogTitle className="max-w-[calc(100%-3rem)] text-xl font-extrabold leading-7 tracking-[-0.025em]">{movie.title}</DialogTitle>
                                <WeeklyPresentationDetails movie={movie} />
                            </div>
                            </motion.div>
                        </DialogPanel>
                    </div>
                </Dialog>
            ) : null}
        </AnimatePresence>
    );
}

export default function Experience() {
    const navigate = useNavigate();
    const [catalog, setCatalog] = useState<WeeklyExperienceCatalog>({ ...initialWeek, movies: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);
    const [selectedMovie, setSelectedMovie] = useState<WeeklyExperienceMovie | null>(null);
    const loaded = useRef(false);
    useNetworkRevalidation(() => setRetryCount(count => count + 1));

    useEffect(() => {
        const controller = new AbortController();
        setLoading(!loaded.current);
        setError(false);
        void getWeeklyExperienceCatalog(controller.signal)
            .then(data => { if (!controller.signal.aborted) { loaded.current = true; setCatalog(data); } })
            .catch((loadError) => {
                if (!controller.signal.aborted) setError(!loaded.current);
            })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [retryCount]);

    return (
        <div className="min-h-dvh bg-[color:var(--cinema-canvas,#08080a)] text-[color:var(--cinema-ink,#f4efe7)]">
            <header className="sticky top-0 z-40 border-b border-[color:var(--cinema-rule,rgba(255,255,255,0.07))] bg-[color:var(--cinema-canvas,#08080a)]/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
                <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-3 px-3 py-2 sm:px-6">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        aria-label="Go back"
                        className="pressable grid h-11 w-11 place-items-center rounded-[10px] text-[color:var(--cinema-secondary,#aaa5af)] hover:bg-muted hover:text-[color:var(--cinema-ink,#f4efe7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bda]"
                    >
                        <ArrowLeft className="h-5 w-5" />
                    </button>
                    <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] border border-[color:var(--cinema-accent,#b8a2e3)]/20 bg-[color:var(--cinema-accent,#a78bda)]/10 text-[color:var(--cinema-accent,#c7adef)]" aria-hidden="true">
                            <Projector className="h-5 w-5" strokeWidth={1.9} />
                        </span>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2"><span className="text-base font-extrabold tracking-[-0.015em]">Experience</span></div>
                            <p className="truncate text-[11px] text-[color:var(--cinema-meta,#85818d)]">The best way to watch it in theaters</p>
                        </div>
                    </div>
                </div>
            </header>

            <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-[var(--app-content-bottom)] pt-5 outline-none sm:px-7 sm:pt-7">
                <section className="mb-5" aria-labelledby="weekly-experience-heading">
                    <h1 id="weekly-experience-heading" className="text-[11px] font-extrabold uppercase tracking-[0.17em] text-[color:var(--cinema-ink,#d9d2ca)]">This week in theaters</h1>
                    <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <p className="text-[13px] text-[color:var(--cinema-meta,#918c97)]">Know what to look for when you book.</p>
                        <p className="text-[10px] font-bold tracking-[0.11em] text-[color:var(--cinema-meta,#706c76)]">{formatTheatricalWeekRange(catalog.weekStart, catalog.weekEnd)}</p>
                    </div>
                </section>

                {error ? (
                    <section className="rounded-[16px] border border-red-400/15 bg-red-400/[0.04] px-6 py-10 text-center" role="alert">
                        <AlertCircle className="mx-auto h-7 w-7 text-red-700 dark:text-red-300" />
                        <h2 className="mt-3 text-sm font-bold">Presentation details are temporarily unavailable</h2>
                        <Button onClick={() => setRetryCount(value => value + 1)} variant="outline" className="mt-5 gap-2 border-border bg-transparent text-[color:var(--cinema-ink,#f4efe7)]"><RefreshCw className="h-4 w-4" /> Retry</Button>
                    </section>
                ) : loading ? (
                    <ExperienceSkeleton />
                ) : catalog.movies.length ? (
                    <section className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 lg:grid-cols-4" aria-label="Verified movies this week">
                        {catalog.movies.map((movie) => <ExperienceMovieCard key={movie.id} movie={movie} onOpen={() => setSelectedMovie(movie)} />)}
                    </section>
                ) : (
                    <section className="rounded-[16px] border border-[color:var(--cinema-rule,rgba(255,255,255,0.07))] bg-white/[0.025] px-6 py-12 text-center">
                        <Projector className="mx-auto h-7 w-7 text-[color:var(--cinema-meta,#77737e)]" />
                        <h2 className="mt-3 text-sm font-bold">Presentation details coming soon</h2>
                        <p className="mx-auto mt-1.5 max-w-sm text-xs leading-5 text-[color:var(--cinema-meta,#85818d)]">Verified booking guidance will appear here as soon as this week’s DCP information is confirmed.</p>
                    </section>
                )}
            </main>

            <PresentationSheet movie={selectedMovie} onClose={() => setSelectedMovie(null)} />
        </div>
    );
}
