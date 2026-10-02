import React, { useEffect, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Projector, RefreshCw, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { FilmPoster } from '../components/FilmPoster';
import { Button } from '../components/ui';
import { formatTheatricalWeekRange, getTheatricalWeek, getWeeklyExperienceCatalog } from '../services/experienceService';
import type { WeeklyExperienceCatalog, WeeklyExperienceMovie } from '../types/experience';

const initialWeek = getTheatricalWeek();

function ExperienceSkeleton() {
    return (
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4" aria-label="Loading this week's presentation guide">
            {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="min-w-0" aria-hidden="true">
                    <div className="aspect-[2/3] animate-pulse rounded-[14px] border border-white/[0.06] bg-white/[0.055]" />
                    <div className="mt-3 h-4 w-3/4 animate-pulse rounded bg-white/[0.055]" />
                    <div className="mt-4 h-2.5 w-16 animate-pulse rounded bg-white/[0.045]" />
                    <div className="mt-2 h-4 w-24 animate-pulse rounded bg-white/[0.055]" />
                    <div className="mt-2 h-3 w-full animate-pulse rounded bg-white/[0.04]" />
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
            className="group min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bda] focus-visible:ring-offset-4 focus-visible:ring-offset-[#08080a]"
            aria-label={`View presentation details for ${movie.title}`}
        >
            <FilmPoster
                src={movie.poster}
                title={movie.title}
                sizes="(max-width: 639px) calc(50vw - 1.5rem), (max-width: 1023px) 30vw, 240px"
                className="w-full rounded-[14px] border-white/[0.09] bg-[#151419] transition-[border-color,opacity] duration-150 group-hover:border-white/[0.16]"
                imageClassName="transition-opacity duration-150 group-active:opacity-90"
            />
            <span className="block px-0.5 pb-0.5 pt-3">
                <span className="line-clamp-2 min-h-10 text-[15px] font-bold leading-5 tracking-[-0.015em] text-[#f4efe7] sm:text-base">{movie.title}</span>
                <span className="mt-2.5 block text-[9px] font-bold uppercase tracking-[0.15em] text-[#85818d]">Best format</span>
                <span className="mt-0.5 block truncate text-sm font-bold leading-5 text-[#b8a2e3]">{movie.recommendation.label}</span>
                <span className="mt-1 block truncate text-[11px] leading-4 text-[#77737e]">{movie.dcpSummary}</span>
            </span>
        </motion.button>
    );
}

function DetailRow({ label, value }: { label: string; value?: string }) {
    if (!value) return null;
    return (
        <div className="grid grid-cols-[minmax(6.25rem,0.8fr)_minmax(0,1.2fr)] gap-4 border-b border-white/[0.06] py-3 last:border-b-0">
            <dt className="text-xs text-[#85818d]">{label}</dt>
            <dd className="min-w-0 text-right text-xs font-semibold leading-5 text-[#e7e1da]">{value}</dd>
        </div>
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
                                className="relative w-full overflow-hidden rounded-t-[24px] border-x border-t border-white/[0.1] bg-[#121115] text-[#f4efe7] shadow-[0_-20px_70px_rgba(0,0,0,0.48)]"
                            >
                            <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-white/20" aria-hidden="true" />
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="Close presentation details"
                                className="pressable absolute right-2.5 top-3 grid h-11 w-11 place-items-center rounded-full text-[#aaa5af] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bda]"
                            >
                                <X className="h-[18px] w-[18px]" />
                            </button>

                            <div className="max-h-[min(78dvh,42rem)] overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 sm:px-6">
                                <DialogTitle className="max-w-[calc(100%-3rem)] text-xl font-extrabold leading-7 tracking-[-0.025em]">{movie.title}</DialogTitle>
                                <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#85818d]">Best format to book</p>
                                <p className="mt-1 text-xl font-extrabold text-[#b8a2e3]">{movie.recommendation.label}</p>
                                <p className="mt-2 max-w-md text-sm leading-6 text-[#aaa5af]">{movie.recommendation.instruction}</p>

                                <div className="my-6 h-px bg-white/[0.08]" />
                                <h3 className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#85818d]">Theatrical presentation</h3>
                                <dl className="mt-2">
                                    <DetailRow label="Resolution" value={movie.presentationData.resolution} />
                                    <DetailRow label="Aspect ratio" value={movie.presentationData.aspectRatio} />
                                    <DetailRow label="Audio" value={movie.presentationData.audioFormats.join(' / ')} />
                                    <DetailRow label="Language" value={movie.presentationData.language} />
                                    <DetailRow label="Subtitles" value={movie.presentationData.subtitles} />
                                    <DetailRow label="Runtime" value={movie.presentationData.runtime} />
                                    <DetailRow label="IMAX" value={movie.presentationData.imaxPresentation} />
                                    <DetailRow label="Film presentation" value={movie.presentationData.filmPresentation} />
                                </dl>
                                <p className="mt-5 text-[10px] leading-4 text-[#696570]">Verified {movie.presentationData.source.verifiedAt} · {movie.presentationData.source.name}</p>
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
    const [selectedMovie, setSelectedMovie] = useState<WeeklyExperienceMovie | null>(null);

    const load = () => {
        const controller = new AbortController();
        setLoading(true);
        setError(false);
        void getWeeklyExperienceCatalog(controller.signal)
            .then(setCatalog)
            .catch((loadError) => {
                if (loadError?.name !== 'AbortError') setError(true);
            })
            .finally(() => setLoading(false));
        return () => controller.abort();
    };

    useEffect(load, []);

    return (
        <div className="min-h-dvh bg-[#08080a] text-[#f4efe7]">
            <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#08080a]/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
                <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-3 px-3 py-2 sm:px-6">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        aria-label="Go back"
                        className="pressable grid h-11 w-11 place-items-center rounded-[10px] text-[#aaa5af] hover:bg-white/[0.06] hover:text-[#f4efe7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bda]"
                    >
                        <ArrowLeft className="h-5 w-5" />
                    </button>
                    <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] border border-[#b8a2e3]/20 bg-[#a78bda]/10 text-[#c7adef]" aria-hidden="true">
                            <Projector className="h-5 w-5" strokeWidth={1.9} />
                        </span>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2"><span className="text-base font-extrabold tracking-[-0.015em]">Experience</span></div>
                            <p className="truncate text-[11px] text-[#85818d]">The best way to watch it in theaters</p>
                        </div>
                    </div>
                </div>
            </header>

            <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-[var(--app-content-bottom)] pt-5 outline-none sm:px-7 sm:pt-7">
                <section className="mb-5" aria-labelledby="weekly-experience-heading">
                    <h1 id="weekly-experience-heading" className="text-[11px] font-extrabold uppercase tracking-[0.17em] text-[#d9d2ca]">This week in theaters</h1>
                    <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <p className="text-[13px] text-[#918c97]">Know what to look for when you book.</p>
                        <p className="text-[10px] font-bold tracking-[0.11em] text-[#706c76]">{formatTheatricalWeekRange(catalog.weekStart, catalog.weekEnd)}</p>
                    </div>
                </section>

                {error ? (
                    <section className="rounded-[16px] border border-red-400/15 bg-red-400/[0.04] px-6 py-10 text-center" role="alert">
                        <AlertCircle className="mx-auto h-7 w-7 text-red-300" />
                        <h2 className="mt-3 text-sm font-bold">Presentation details are temporarily unavailable</h2>
                        <Button onClick={load} variant="outline" className="mt-5 gap-2 border-white/10 bg-transparent text-[#f4efe7]"><RefreshCw className="h-4 w-4" /> Retry</Button>
                    </section>
                ) : loading ? (
                    <ExperienceSkeleton />
                ) : catalog.movies.length ? (
                    <section className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 lg:grid-cols-4" aria-label="Verified movies this week">
                        {catalog.movies.map((movie) => <ExperienceMovieCard key={movie.id} movie={movie} onOpen={() => setSelectedMovie(movie)} />)}
                    </section>
                ) : (
                    <section className="rounded-[16px] border border-white/[0.07] bg-white/[0.025] px-6 py-12 text-center">
                        <Projector className="mx-auto h-7 w-7 text-[#77737e]" />
                        <h2 className="mt-3 text-sm font-bold">Presentation details coming soon</h2>
                        <p className="mx-auto mt-1.5 max-w-sm text-xs leading-5 text-[#85818d]">Verified booking guidance will appear here as soon as this week’s DCP information is confirmed.</p>
                    </section>
                )}
            </main>

            <PresentationSheet movie={selectedMovie} onClose={() => setSelectedMovie(null)} />
        </div>
    );
}
