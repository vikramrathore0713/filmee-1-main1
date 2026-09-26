import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, CalendarDays, ChevronRight, Database, Projector, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui';
import { getExperienceCatalog } from '../services/experienceService';
import type { CinemaFormat, ExperienceCatalogMovie } from '../types/experience';
import { formatCalendarDate } from '../utils/dateUtils';
import { getCinemaFormatLabel } from '../utils/experienceRecommendations';

type Catalog = { nowPlaying: ExperienceCatalogMovie[]; comingSoon: ExperienceCatalogMovie[] };

function ExperienceMovieCard({ movie, comingSoon = false }: { movie: ExperienceCatalogMovie; comingSoon?: boolean }) {
    const navigate = useNavigate();
    return (
        <button
            type="button"
            onClick={() => navigate(`/movie/${movie.id}/experience`)}
            className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card text-left shadow-sm transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={`Open theatrical experience for ${movie.title}`}
        >
            <span className="relative block aspect-[2/3] w-full overflow-hidden bg-muted">
                {movie.poster ? (
                    <img src={movie.poster} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" loading="lazy" />
                ) : (
                    <span className="grid h-full place-items-center text-muted-foreground"><Projector className="h-9 w-9" /></span>
                )}
                <span className="absolute left-2.5 top-2.5 rounded-full border border-white/15 bg-black/75 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-white backdrop-blur-md">
                    {movie.recommendation.tier}
                </span>
            </span>
            <span className="flex min-h-32 w-full flex-col p-3.5">
                <span className="line-clamp-2 text-sm font-extrabold leading-5 text-foreground sm:text-base">{movie.title}</span>
                <span className="mt-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">Best experience</span>
                <span className="mt-0.5 text-sm font-extrabold text-primary">{movie.recommendation.label}</span>
                <span className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{movie.recommendation.summary}</span>
                {comingSoon && movie.releaseDate ? (
                    <span className="mt-auto flex items-center gap-1.5 pt-3 text-xs font-semibold text-muted-foreground">
                        <CalendarDays className="h-3.5 w-3.5" /> {formatCalendarDate(movie.releaseDate, 'en-US', { month: 'short', day: 'numeric' })}
                    </span>
                ) : null}
            </span>
        </button>
    );
}

function EmptySection({ comingSoon = false }: { comingSoon?: boolean }) {
    return (
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 px-6 py-10 text-center">
            <Projector className="mx-auto h-7 w-7 text-muted-foreground" />
            <h3 className="mt-3 text-sm font-bold text-foreground">No verified {comingSoon ? 'coming-soon' : 'current'} presentations yet</h3>
            <p className="mx-auto mt-1.5 max-w-lg text-xs leading-5 text-muted-foreground">
                Filmee only lists a format after its theatrical presentation has a traceable source. New verified records will appear here automatically.
            </p>
        </div>
    );
}

export default function Experience() {
    const navigate = useNavigate();
    const [catalog, setCatalog] = useState<Catalog>({ nowPlaying: [], comingSoon: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [activeFormat, setActiveFormat] = useState<'ALL' | CinemaFormat>('ALL');

    const load = () => {
        const controller = new AbortController();
        setLoading(true);
        setError(false);
        void getExperienceCatalog(controller.signal)
            .then(setCatalog)
            .catch((loadError) => {
                if (loadError?.name !== 'AbortError') setError(true);
            })
            .finally(() => setLoading(false));
        return () => controller.abort();
    };

    useEffect(load, []);

    const formats = useMemo(() => Array.from(new Set(catalog.nowPlaying.map((movie) => movie.recommendation.format))), [catalog.nowPlaying]);
    const filteredNowPlaying = activeFormat === 'ALL'
        ? catalog.nowPlaying
        : catalog.nowPlaying.filter((movie) => movie.recommendation.format === activeFormat);
    const bestExperiences = catalog.nowPlaying.slice(0, 4);

    return (
        <div className="min-h-dvh bg-background pb-32 text-foreground">
            <header className="sticky top-0 z-40 border-b border-border/70 bg-background/92 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
                <div className="mx-auto flex min-h-14 max-w-6xl items-center gap-3 px-3 py-2 sm:px-6">
                    <button type="button" onClick={() => navigate(-1)} aria-label="Go back" className="pressable grid h-11 w-11 place-items-center rounded-[10px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        <ArrowLeft className="h-5 w-5" />
                    </button>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2"><Projector className="h-5 w-5 text-primary" /><span className="text-sm font-extrabold">Experience</span></div>
                        <p className="truncate text-[11px] text-muted-foreground">The best way to watch it in theaters</p>
                    </div>
                </div>
            </header>

            <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-10 pt-7 outline-none sm:px-7 sm:pt-10">
                <section className="max-w-3xl">
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-primary">Theatrical presentation guide</p>
                    <h1 className="mt-2 text-3xl font-black tracking-[-0.04em] sm:text-5xl">See movies the way they were meant to be seen.</h1>
                    <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">Movie-specific recommendations built from verified presentation formats—not a generic ranking of cinema brands.</p>
                </section>

                {error ? (
                    <section className="mt-8 rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-8 text-center" role="alert">
                        <AlertCircle className="mx-auto h-8 w-8 text-red-500" />
                        <h2 className="mt-3 text-lg font-bold">Experience data is temporarily unavailable</h2>
                        <Button onClick={load} variant="outline" className="mt-5 gap-2"><RefreshCw className="h-4 w-4" />Retry</Button>
                    </section>
                ) : loading ? (
                    <div className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Loading theatrical experiences">
                        {Array.from({ length: 4 }, (_, index) => <div key={index} className="aspect-[2/3] animate-pulse rounded-2xl bg-muted" />)}
                    </div>
                ) : (
                    <>
                        <section className="mt-9 overflow-hidden rounded-2xl border border-primary/20 bg-primary/[0.045] p-5 sm:p-7" aria-labelledby="cinephile-library-heading">
                            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                                <div className="max-w-2xl">
                                    <div className="flex items-center gap-2 text-primary"><Database className="h-4 w-4" /><span className="text-[10px] font-black uppercase tracking-[0.18em]">Cinephile Library</span></div>
                                    <h2 id="cinephile-library-heading" className="mt-2 text-xl font-black tracking-tight sm:text-2xl">Go beyond the format badge.</h2>
                                    <p className="mt-2 text-sm leading-6 text-muted-foreground">Search IMAX filming and formatting programs, every published aspect-ratio variant, Indian IMAX DMR, Dolby Cinema and HDR releases, projector types, flat auditoriums, and measured screen sizes.</p>
                                    <div className="mt-4 flex flex-wrap gap-2">
                                        {['Movie ratios', 'Projection systems', 'Screen geometry'].map((label) => <span key={label} className="rounded-full border border-border bg-background/70 px-2.5 py-1 text-[11px] font-bold text-muted-foreground">{label}</span>)}
                                    </div>
                                </div>
                                <button type="button" onClick={() => navigate('/experience/library')} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground shadow-sm hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background">
                                    Explore technical data <ChevronRight className="h-4 w-4" />
                                </button>
                            </div>
                        </section>

                        <section className="mt-10" aria-labelledby="best-experiences-heading">
                            <div className="mb-4 flex items-end justify-between gap-4">
                                <div><h2 id="best-experiences-heading" className="text-xl font-black tracking-tight">Best Experiences Right Now</h2><p className="mt-1 text-xs text-muted-foreground">Premium presentation makes a meaningful difference for these releases.</p></div>
                            </div>
                            {bestExperiences.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{bestExperiences.map((movie) => <ExperienceMovieCard key={movie.id} movie={movie} />)}</div> : <EmptySection />}
                        </section>

                        <section className="mt-12" aria-labelledby="now-playing-heading">
                            <h2 id="now-playing-heading" className="text-xl font-black tracking-tight">Now Playing</h2>
                            <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                                <button type="button" onClick={() => setActiveFormat('ALL')} aria-pressed={activeFormat === 'ALL'} className={`min-h-10 shrink-0 rounded-full border px-4 text-xs font-bold ${activeFormat === 'ALL' ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground'}`}>All</button>
                                {formats.map((format) => <button key={format} type="button" onClick={() => setActiveFormat(format)} aria-pressed={activeFormat === format} className={`min-h-10 shrink-0 rounded-full border px-4 text-xs font-bold ${activeFormat === format ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground'}`}>{getCinemaFormatLabel(format)}</button>)}
                            </div>
                            {filteredNowPlaying.length ? <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{filteredNowPlaying.map((movie) => <ExperienceMovieCard key={movie.id} movie={movie} />)}</div> : <div className="mt-3"><EmptySection /></div>}
                        </section>

                        <section className="mt-12" aria-labelledby="coming-soon-heading">
                            <h2 id="coming-soon-heading" className="text-xl font-black tracking-tight">Coming Soon</h2>
                            <p className="mt-1 text-xs text-muted-foreground">Announced premium presentations with verified sources.</p>
                            {catalog.comingSoon.length ? <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{catalog.comingSoon.map((movie) => <ExperienceMovieCard key={movie.id} movie={movie} comingSoon />)}</div> : <div className="mt-4"><EmptySection comingSoon /></div>}
                        </section>
                    </>
                )}
            </main>
        </div>
    );
}
