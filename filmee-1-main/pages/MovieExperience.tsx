import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, ChevronDown, ExternalLink, Film, MapPin, Projector, ShieldCheck } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/ui';
import { TMDB_IMAGE_BASE } from '../mockDb';
import { getMovieExperience } from '../services/experienceService';
import { fetchTMDB } from '../services/tmdbService';
import type { MovieExperienceData, MoviePresentation } from '../types/experience';
import { formatCalendarDate } from '../utils/dateUtils';
import { getCinemaFormatLabel } from '../utils/experienceRecommendations';

type MovieContext = { id: string; title: string; poster?: string; releaseDate?: string };

const detailRows = (presentation: MoviePresentation): Array<[string, string]> => [
    ['Original theatrical ratio', presentation.standardAspectRatio || ''],
    ['Expanded IMAX ratio', presentation.imaxExpandedRatio || ''],
    ['Expanded IMAX presentation', presentation.imaxExpandedPresentation ? 'Yes — exact ratio not verified' : ''],
    ['Expanded IMAX footage', presentation.imaxExpandedDurationMinutes ? `${presentation.imaxExpandedDurationMinutes} minutes` : ''],
    ['Filmed for IMAX', presentation.filmedForImax ? 'Yes' : ''],
    ['IMAX DMR', presentation.imaxDmr ? 'Yes' : ''],
    ['IMAX 70mm release', presentation.imax70mmRelease ? 'Yes' : ''],
    ['5-perf 70mm release', presentation.standard70mmRelease ? 'Yes' : ''],
    ['35mm release', presentation.release35mm ? 'Yes' : ''],
    ['Dolby Vision theatrical', presentation.dolbyVisionTheatrical ? 'Yes' : ''],
    ['Dolby Atmos theatrical', presentation.dolbyAtmosTheatrical ? 'Yes' : ''],
    ['HDR presentation', presentation.hdrPresentation ? presentation.hdrType || 'Yes' : ''],
    ['HFR', presentation.hfr ? presentation.hfrFps ? `${presentation.hfrFps} fps` : 'Yes' : ''],
    ['3D', presentation.presentation3d ? 'Yes' : ''],
    ['IMAX 3D', presentation.imax3d ? 'Yes' : ''],
    ['DCP resolution', presentation.dcpResolution || ''],
    ['Digital intermediate', presentation.digitalIntermediateResolution || ''],
    ['Camera systems', presentation.cameraSystems?.join(', ') || ''],
].filter((row): row is [string, string] => Boolean(row[1]));

export default function MovieExperience() {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const [movie, setMovie] = useState<MovieContext | null>(null);
    const [experience, setExperience] = useState<MovieExperienceData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError(false);
        Promise.all([
            fetchTMDB(`/movie/${id}`, {}, controller.signal),
            getMovieExperience(id),
        ]).then(([movieData, experienceData]) => {
            setMovie({
                id,
                title: movieData.title || experienceData?.presentation.movieTitle || 'Movie',
                poster: movieData.poster_path ? `${TMDB_IMAGE_BASE}${movieData.poster_path}` : experienceData?.presentation.moviePoster,
                releaseDate: movieData.release_date || experienceData?.presentation.releaseDate,
            });
            setExperience(experienceData);
        }).catch((loadError) => {
            if (loadError?.name !== 'AbortError') setError(true);
        }).finally(() => setLoading(false));
        return () => controller.abort();
    }, [id]);

    const best = experience?.recommendations[0];
    const alternatives = experience?.recommendations.slice(1) || [];
    const details = experience ? detailRows(experience.presentation) : [];
    const uniqueSources = useMemo(() => Array.from(new Map(
        (experience?.sources || []).map((source) => [`${source.sourceName}:${source.sourceUrl}`, source]),
    ).values()), [experience?.sources]);

    return (
        <div className="min-h-dvh bg-background pb-32 text-foreground">
            <header className="sticky top-0 z-40 border-b border-border/70 bg-background/92 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
                <div className="mx-auto flex min-h-14 max-w-4xl items-center gap-3 px-3 py-2 sm:px-6">
                    <button type="button" onClick={() => navigate(-1)} aria-label="Go back" className="pressable grid h-11 w-11 place-items-center rounded-[10px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><ArrowLeft className="h-5 w-5" /></button>
                    <Projector className="h-5 w-5 text-primary" />
                    <span className="truncate text-sm font-extrabold">Theatrical Experience</span>
                </div>
            </header>

            <main id="main-content" tabIndex={-1} className="mx-auto max-w-4xl px-4 pb-10 pt-6 outline-none sm:px-7 sm:pt-9">
                {loading ? (
                    <div aria-label="Loading theatrical experience" className="space-y-5"><div className="h-32 animate-pulse rounded-2xl bg-muted" /><div className="h-72 animate-pulse rounded-2xl bg-muted" /></div>
                ) : error || !movie ? (
                    <section className="rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-8 text-center" role="alert"><AlertCircle className="mx-auto h-8 w-8 text-red-500" /><h1 className="mt-3 text-xl font-bold">Experience details are unavailable</h1><Button variant="outline" onClick={() => window.location.reload()} className="mt-5">Retry</Button></section>
                ) : (
                    <>
                        <section className="flex items-center gap-4 border-b border-border pb-6">
                            <div className="h-24 w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-muted sm:h-28 sm:w-[4.7rem]">{movie.poster ? <img src={movie.poster} alt={`${movie.title} poster`} className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center"><Film className="h-6 w-6 text-muted-foreground" /></span>}</div>
                            <div className="min-w-0"><p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-primary">Experience guide</p><h1 className="mt-1 text-2xl font-black tracking-[-0.035em] sm:text-4xl">{movie.title}</h1>{movie.releaseDate ? <p className="mt-1.5 text-xs font-medium text-muted-foreground">{formatCalendarDate(movie.releaseDate)}</p> : null}</div>
                        </section>

                        {!experience || !best ? (
                            <section className="mt-7 rounded-2xl border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
                                <Projector className="mx-auto h-9 w-9 text-muted-foreground" />
                                <h2 className="mt-4 text-xl font-black">Presentation details unavailable</h2>
                                <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted-foreground">We don’t yet have verified premium-format information for this movie. Filmee will not guess from a theater brand or a home-video release.</p>
                            </section>
                        ) : (
                            <>
                                <section className="mt-7 overflow-hidden rounded-2xl border border-primary/25 bg-primary/[0.055] p-6 sm:p-8" aria-labelledby="best-way-heading">
                                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">{best.tier}</p>
                                    <h2 id="best-way-heading" className="mt-2 text-3xl font-black tracking-[-0.04em] sm:text-5xl">{best.label}</h2>
                                    <p className="mt-2 text-sm font-semibold text-foreground/85 sm:text-base">{best.summary}</p>
                                    <ul className="mt-5 space-y-2 text-sm text-muted-foreground">{best.details.map((detail) => <li key={detail} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{detail}</li>)}</ul>
                                    <details className="group mt-6 border-t border-primary/15 pt-4"><summary className="flex cursor-pointer list-none items-center justify-between text-sm font-extrabold text-foreground focus-visible:outline-none"><span>Why is this recommended?</span><ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /></summary><p className="mt-3 text-sm leading-6 text-muted-foreground">{best.why}</p></details>
                                </section>

                                {alternatives.length ? <section className="mt-10" aria-labelledby="formats-heading"><h2 id="formats-heading" className="text-xl font-black">Formats</h2><div className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{alternatives.map((item) => <article key={item.format} className="p-5 sm:p-6"><div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-lg font-black">{item.label}</h3><span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-primary">{item.tier}</span></div><p className="mt-1 text-sm text-muted-foreground">{item.summary}</p><ul className="mt-3 flex flex-wrap gap-2">{item.details.map((detail) => <li key={detail} className="rounded-full border border-border bg-muted/45 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">{detail}</li>)}</ul></article>)}</div></section> : null}

                                {details.length || experience.presentation.technicalNotes?.length ? <section className="mt-10" aria-labelledby="presentation-details-heading"><h2 id="presentation-details-heading" className="text-xl font-black">Presentation Details</h2><div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card"><dl className="divide-y divide-border">{details.map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 px-5 py-3.5 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-bold text-foreground">{value}</dd></div>)}</dl>{experience.presentation.technicalNotes?.length ? <div className="border-t border-border p-5"><h3 className="text-xs font-extrabold uppercase tracking-[0.14em] text-muted-foreground">Verified notes</h3><ul className="mt-3 space-y-2 text-sm leading-6 text-foreground/85">{experience.presentation.technicalNotes.map((note) => <li key={note}>{note}</li>)}</ul></div> : null}</div></section> : null}

                                <section className="mt-10" aria-labelledby="where-heading"><h2 id="where-heading" className="text-xl font-black">Where to Experience It</h2><p className="mt-1 text-xs text-muted-foreground">Only current screenings with a traceable format listing appear here.</p>{experience.screenings.length ? <div className="mt-4 space-y-3">{experience.screenings.map((screening) => <article key={screening.id} className="rounded-2xl border border-border bg-card p-5"><div className="flex items-start justify-between gap-3"><div><h3 className="font-black">{screening.theater?.name || 'Verified theater'}</h3><p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{[screening.theater?.city, screening.theater?.stateOrProvince].filter(Boolean).join(', ')}</p></div><span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-extrabold text-primary">{getCinemaFormatLabel(screening.format)}</span></div><div className="mt-4 flex flex-wrap items-center gap-2"><span className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm font-bold">{screening.localDate} · {screening.localTime}</span>{screening.auditorium?.screenName ? <span className="text-xs text-muted-foreground">{screening.auditorium.screenName}</span> : null}</div>{screening.compatibilityReason ? <p className="mt-4 text-xs leading-5 text-muted-foreground"><strong className="text-foreground">Why this screen?</strong> {screening.compatibilityReason}</p> : null}{screening.ticketUrl ? <a href={screening.ticketUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-xs font-bold hover:bg-muted">View tickets <ExternalLink className="h-3.5 w-3.5" /></a> : null}</article>)}</div> : <div className="mt-4 rounded-2xl border border-dashed border-border bg-muted/20 px-6 py-9 text-center"><MapPin className="mx-auto h-7 w-7 text-muted-foreground" /><h3 className="mt-3 text-sm font-bold">No verified current screenings</h3><p className="mx-auto mt-1.5 max-w-lg text-xs leading-5 text-muted-foreground">Compatible formats may exist, but Filmee does not yet have a reliable current theater listing for this movie.</p></div>}</section>

                                {uniqueSources.length ? <section className="mt-10 border-t border-border pt-6" aria-labelledby="sources-heading"><div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /><h2 id="sources-heading" className="text-sm font-black">Technical sources</h2></div><div className="mt-3 flex flex-wrap gap-2">{uniqueSources.map((source) => <a key={`${source.sourceName}:${source.sourceUrl}`} href={source.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">{source.sourceName}<ExternalLink className="h-3 w-3" /></a>)}</div>{experience.presentation.lastVerifiedAt ? <p className="mt-3 text-[11px] text-muted-foreground">Last verified {formatCalendarDate(experience.presentation.lastVerifiedAt.slice(0, 10))}</p> : null}</section> : null}
                            </>
                        )}
                    </>
                )}
            </main>
        </div>
    );
}
