import React, { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Calendar, MapPin, Star, Film, Tv, AlertCircle, RefreshCw } from 'lucide-react';
import { Badge, Button } from '../components/ui';
import { Person } from '../types';
import { TMDB_IMAGE_BASE, TMDB_BACKDROP_BASE } from '../mockDb';
import { fetchTMDB } from '../services/tmdbService';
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

export default function PersonDetails() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();

    const [details, setDetails] = useState<FullPersonDetails | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        if (id) {
            setLoading(true);
            setError(false);
            fetchTMDB(`/person/${id}`, { append_to_response: "combined_credits,images" })
                .then(data => {
                    setDetails(data);
                })
                .catch(err => {
                    console.error("Failed to fetch person details", err);
                    setError(true);
                })
                .finally(() => setLoading(false));
        }
    }, [id]);

    if (loading) {
        return (
            <div className="flex min-h-dvh items-center justify-center bg-background">
                <div className="h-12 w-12 animate-spin rounded-full border-2 border-primary/20 border-t-primary"></div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex min-h-dvh items-center justify-center bg-background p-4">
                <div className="cinema-card flex max-w-sm flex-col items-center p-7 text-center">
                    <AlertCircle className="w-12 h-12 text-red-500 mb-4" />
                    <h2 className="mb-2 text-xl font-bold text-foreground">Unable to load details</h2>
                    <p className="mb-6 text-muted-foreground">We couldn't connect to the movie database.</p>
                    <Button onClick={() => window.location.reload()} className="gap-2 bg-red-600 hover:bg-red-700 text-white">
                        <RefreshCw className="w-4 h-4" />
                        Retry
                    </Button>
                    <Button variant="ghost" onClick={() => navigateBackOrHome(navigate)} className="mt-2">
                        Go Back
                    </Button>
                </div>
            </div>
        );
    }

    if (!details) return null;

    const knownFor = details?.combined_credits?.cast
        ?.sort((a, b) => b.popularity - a.popularity)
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
            <div className="relative h-64 overflow-hidden bg-black md:h-80">
                {knownFor[0]?.backdrop_path && (
                    <img
                        src={`${TMDB_BACKDROP_BASE}${knownFor[0].backdrop_path}`}
                        className="h-full w-full object-cover opacity-45"
                        alt="Backdrop"
                    />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-background via-black/30 to-black/35" />
                <div className="absolute top-0 left-0 w-full p-4 z-10">
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Go back"
                        className="border border-white/10 bg-black/35 text-white hover:bg-black/60"
                        onClick={() => navigateBackOrHome(navigate)}
                    >
                        <ArrowLeft className="w-6 h-6" />
                    </Button>
                </div>
            </div>

            <div className="relative z-10 mx-auto -mt-32 max-w-5xl px-5 md:px-10">
                <div className="flex flex-col md:flex-row gap-8 md:gap-12">

                    {/* Profile Image */}
                    <div className="shrink-0">
                        <div className="poster-depth h-72 w-48 overflow-hidden rounded-2xl border border-border bg-muted md:h-96 md:w-64">
                            {details.profile_path ? (
                                <img
                                    src={`${TMDB_IMAGE_BASE}${details.profile_path}`}
                                    alt={details.name}
                                    className="w-full h-full object-cover"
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
                        <h1 className="mb-4 text-4xl font-black text-foreground md:text-5xl">{details.name}</h1>

                        <div className="mb-6 flex flex-wrap gap-4 text-sm text-muted-foreground">
                            {details.birthday && (
                                <div className="flex items-center gap-1.5">
                                    <Calendar className="w-4 h-4" />
                                    <span>{details.birthday}</span>
                                </div>
                            )}
                            {details.place_of_birth && (
                                <div className="flex items-center gap-1.5">
                                    <MapPin className="w-4 h-4" />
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
                                <h3 className="mb-2 text-xl font-bold text-foreground">Biography</h3>
                                <p className="whitespace-pre-line text-base leading-relaxed text-muted-foreground md:text-lg">
                                    {details.biography || "No biography available."}
                                </p>
                            </div>
                        )}
                    </div>
                </div>

                <div className="mt-16 space-y-12">
                    {/* Known For */}
                    {knownFor.length > 0 && (
                        <section>
                            <h3 className="mb-6 flex items-center gap-2 text-2xl font-bold text-foreground">
                                <Star className="w-6 h-6 text-yellow-500 fill-yellow-500" /> Known For
                            </h3>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                {knownFor.map((item: any) => (
                                    <Link
                                        key={item.id}
                                        to={`/${item.media_type === 'tv' ? 'tv' : 'movie'}/${item.id}`}
                                        className="pressable group w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                    >
                                        <div className="poster-depth mb-3 aspect-[2/3] overflow-hidden rounded-xl border border-border bg-muted">
                                            {item.poster_path ? (
                                                <img
                                                    src={`${TMDB_IMAGE_BASE}${item.poster_path}`}
                                                    alt={item.title || item.name}
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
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
                            <h3 className="mb-6 text-2xl font-bold text-foreground">Full filmography <span className="text-muted-foreground">({filmography.length})</span></h3>
                            <div className="overflow-hidden rounded-2xl border border-border bg-card">
                                <div className="divide-y divide-border">
                                    {filmography.map((item: any, index: number) => {
                                        const year = (item.release_date || item.first_air_date || "").split('-')[0];
                                        return (
                                            <Link
                                                key={`${item.id}-${index}`}
                                                to={`/${item.media_type === 'tv' ? 'tv' : 'movie'}/${item.id}`}
                                                className="pressable flex w-full items-center gap-4 p-4 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:gap-6"
                                            >
                                                <span className="w-14 text-center font-bold tabular-nums text-muted-foreground sm:w-16">{year || "—"}</span>
                                                <div className="flex-1">
                                                    <p className="text-base font-bold text-foreground sm:text-lg">{item.title || item.name}</p>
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
