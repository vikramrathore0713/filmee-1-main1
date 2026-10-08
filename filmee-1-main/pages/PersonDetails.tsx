import React, { useState, useEffect, useRef } from 'react';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Calendar, MapPin, Star, Film, Tv, AlertCircle, RefreshCw } from 'lucide-react';
import { Badge, Button } from '../components/ui';
import { Person } from '../types';
import { TMDB_IMAGE_BASE, TMDB_BACKDROP_BASE } from '../mockDb';
import { fetchTMDB, readTMDBCache } from '../services/tmdbService';
import { navigateBackOrHome } from '../utils/navigation';

interface FullPersonDetails extends Person {
    combined_credits?: {
        cast: any[];
        crew: any[];
    };
    images?: {
        profiles: any[];
    };
}
const PERSON_PARAMS = { append_to_response: 'combined_credits,images' };

export default function PersonDetails() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();

    const [details, setDetails] = useState<FullPersonDetails | null>(() => readTMDBCache(`/person/${id}`, PERSON_PARAMS) ?? null);
    const [loading, setLoading] = useState(() => !readTMDBCache(`/person/${id}`, PERSON_PARAMS));
    const [error, setError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);
    const detailsRef = useRef(details);
    detailsRef.current = details;
    useNetworkRevalidation(() => setRetryCount(count => count + 1));

    useEffect(() => {
        const controller = new AbortController();
        if (id) {
            const cached = readTMDBCache(`/person/${id}`, PERSON_PARAMS);
            const retained = String(detailsRef.current?.id) === id ? detailsRef.current : null;
            setDetails(cached ?? retained);
            setLoading(!cached && !retained);
            setError(false);
            fetchTMDB(`/person/${id}`, PERSON_PARAMS, controller.signal)
                .then(data => {
                    if (!controller.signal.aborted) setDetails(data);
                })
                .catch(err => {
                    if (!controller.signal.aborted) {
                        console.error("Failed to fetch person details", err);
                        setError(!cached && !retained);
                    }
                })
                .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        }
        return () => controller.abort();
    }, [id, retryCount]);

    if (loading) {
        return (
            <div className="min-h-dvh bg-background pb-24" role="status" aria-label="Loading person details">
                <div className="relative h-60 bg-muted/40 sm:h-72 md:h-80">
                    <Button variant="ghost" size="icon" aria-label="Go back" onClick={() => navigateBackOrHome(navigate)} className="absolute left-3 top-[calc(.75rem+env(safe-area-inset-top))] h-11 w-11 rounded-full">
                        <ArrowLeft className="h-5 w-5" />
                    </Button>
                </div>
                <div className="relative mx-auto -mt-24 max-w-5xl px-5 md:px-10" aria-hidden="true">
                    <div className="flex flex-col gap-7 md:flex-row md:gap-10">
                        <div className="aspect-[2/3] w-40 animate-pulse rounded-xl bg-muted motion-reduce:animate-none sm:w-48 md:w-56" />
                        <div className="flex-1 space-y-4 pt-4 md:pt-36">
                            <div className="h-9 w-2/3 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
                            <div className="h-4 w-1/2 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
                            <div className="h-24 animate-pulse rounded-xl bg-muted/60 motion-reduce:animate-none" />
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex min-h-dvh items-center justify-center bg-background p-4">
                <div className="flex max-w-sm flex-col items-center border-y border-border px-5 py-10 text-center">
                    <span className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-destructive/10 text-destructive"><AlertCircle className="h-5 w-5" /></span>
                    <h2 className="mb-2 text-xl font-extrabold text-foreground">Unable to load details</h2>
                    <p className="mb-6 text-sm leading-6 text-muted-foreground">We couldn't connect to the movie database.</p>
                    <Button onClick={() => setRetryCount(count => count + 1)} className="min-h-11 gap-2 rounded-xl px-5">
                        <RefreshCw className="h-4 w-4" />
                        Retry
                    </Button>
                    <Button variant="ghost" onClick={() => navigateBackOrHome(navigate)} className="mt-2 min-h-11 rounded-xl">
                        Go back
                    </Button>
                </div>
            </div>
        );
    }

    if (!details) return null;

    const knownFor = [...(details.combined_credits?.cast ?? [])]
        .sort((a, b) => b.popularity - a.popularity)
        .slice(0, 8) || [];

    // Group filmography by year
    const filmography = details?.combined_credits?.cast
        ?.filter(item => item.release_date || item.first_air_date)
        ?.sort((a, b) => {
            const dateA = new Date(a.release_date || a.first_air_date || 0);
            const dateB = new Date(b.release_date || b.first_air_date || 0);
            return dateB.getTime() - dateA.getTime();
        }) || [];

    return (
        <div className="min-h-dvh bg-background pb-24 text-foreground">
            {/* Header / Cover */}
            <div className="relative h-60 overflow-hidden bg-[#09090b] sm:h-72 md:h-80">
                {knownFor[0]?.backdrop_path && (
                    <img
                        src={`${TMDB_BACKDROP_BASE}${knownFor[0].backdrop_path}`}
                        className="h-full w-full object-cover opacity-55"
                        alt=""
                    />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-background via-black/25 to-black/45" />
                <div className="absolute left-0 top-0 z-10 w-full p-3 pt-[calc(.75rem+env(safe-area-inset-top))] sm:p-5">
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Go back"
                        className="h-11 w-11 rounded-full border border-white/15 bg-black/45 text-white shadow-none backdrop-blur-md hover:bg-black/65"
                        onClick={() => navigateBackOrHome(navigate)}
                    >
                        <ArrowLeft className="h-5 w-5" />
                    </Button>
                </div>
            </div>

            <div className="relative z-10 mx-auto -mt-24 max-w-5xl px-5 sm:-mt-28 md:-mt-32 md:px-10">
                <div className="flex flex-col gap-7 md:flex-row md:gap-10">

                    {/* Profile Image */}
                    <div className="shrink-0">
                        <div className="aspect-[2/3] w-40 overflow-hidden rounded-xl border border-white/15 bg-muted shadow-[0_16px_40px_rgba(0,0,0,.18)] sm:w-48 md:w-56">
                            {details.profile_path ? (
                                <img
                                    src={`${TMDB_IMAGE_BASE}${details.profile_path}`}
                                    alt={details.name}
                                    className="h-full w-full object-cover"
                                />
                            ) : (
                                <div className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground">
                                    <span className="text-6xl font-bold">{details.name.charAt(0)}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Info */}
                    <div className="flex-1 pt-4 md:pt-36">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Person</p>
                        <h1 className="mb-4 text-4xl font-black tracking-[-0.045em] text-foreground md:text-5xl">{details.name}</h1>

                        <div className="mb-7 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
                            {details.birthday && (
                                <div className="flex items-center gap-1.5">
                                    <Calendar className="h-4 w-4" aria-hidden="true" />
                                    <span>{details.birthday}</span>
                                </div>
                            )}
                            {details.place_of_birth && (
                                <div className="flex items-center gap-1.5">
                                    <MapPin className="h-4 w-4" aria-hidden="true" />
                                    <span>{details.place_of_birth}</span>
                                </div>
                            )}
                            {details.known_for_department && (
                                <Badge variant="secondary">
                                    {details.known_for_department}
                                </Badge>
                            )}
                        </div>

                        {details.biography && (
                            <div className="prose prose-slate max-w-none">
                                <h2 className="mb-2 text-lg font-extrabold tracking-[-0.02em] text-foreground">Biography</h2>
                                <p className="max-w-3xl whitespace-pre-line text-[15px] leading-7 text-foreground/80 md:text-base">
                                    {details.biography || "No biography available."}
                                </p>
                            </div>
                        )}
                    </div>
                </div>

                <div className="mt-14 space-y-14">
                    {/* Known For */}
                    {knownFor.length > 0 && (
                        <section>
                            <div className="mb-5 flex items-center justify-between border-b border-border pb-3">
                                <h2 className="text-2xl font-extrabold tracking-[-0.035em] text-foreground">Known for</h2>
                                <Star className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                            </div>
                            <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                                {knownFor.map((item: any) => (
                                    <Link
                                        key={item.id}
                                        data-poster-pressable
                                        to={`/${item.media_type === 'tv' ? 'tv' : 'movie'}/${item.id}`}
                                        className="pressable group w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                    >
                                        <div className="mb-3 aspect-[2/3] overflow-hidden rounded-xl border border-border bg-muted shadow-[0_8px_24px_rgba(0,0,0,.08)] transition-transform duration-200 group-hover:-translate-y-0.5">
                                            {item.poster_path ? (
                                                <img
                                                    src={`${TMDB_IMAGE_BASE}${item.poster_path}`}
                                                    alt={item.title || item.name}
                                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                                                />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center text-muted-foreground/40">
                                                    <Film className="w-8 h-8" />
                                                </div>
                                            )}
                                        </div>
                                        <h4 className="line-clamp-1 text-sm font-bold text-foreground group-hover:text-primary">
                                            {item.title || item.name}
                                        </h4>
                                        <p className="text-xs text-muted-foreground">
                                            {item.media_type === 'tv' ? 'TV Series' : 'Movie'}
                                        </p>
                                    </Link>
                                ))}
                            </div>
                        </section>
                    )}

                    {/* Full Filmography */}
                    {filmography.length > 0 && (
                        <section>
                            <h2 className="mb-5 text-2xl font-extrabold tracking-[-0.035em] text-foreground">Filmography <span className="text-base font-semibold text-muted-foreground">{filmography.length}</span></h2>
                            <div className="overflow-hidden border-y border-border">
                                <div className="divide-y divide-border">
                                    {filmography.map((item: any, index: number) => {
                                        const year = (item.release_date || item.first_air_date || "").split('-')[0];
                                        return (
                                            <Link
                                                key={`${item.id}-${index}`}
                                                to={`/${item.media_type === 'tv' ? 'tv' : 'movie'}/${item.id}`}
                                                className="pressable flex min-h-16 w-full items-center gap-4 px-1 py-3 text-left hover:bg-muted/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:gap-6 sm:px-2"
                                            >
                                                <span className="w-12 text-left text-sm font-bold tabular-nums text-muted-foreground sm:w-14">{year || "—"}</span>
                                                <div className="flex-1">
                                                    <p className="text-sm font-bold text-foreground sm:text-base">{item.title || item.name}</p>
                                                    <div className="mt-0.5 flex items-center gap-2 text-sm text-muted-foreground">
                                                        {item.media_type === 'tv' ? <Tv className="w-4 h-4" /> : <Film className="w-4 h-4" />}
                                                        <span>{item.character ? `as ${item.character}` : item.job}</span>
                                                    </div>
                                                </div>
                                            </Link>
                                        );
                                    })}
                                </div>
                            </div>
                        </section>
                    )}
                </div>
            </div>
        </div>
    );
}
