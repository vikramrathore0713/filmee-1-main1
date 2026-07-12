import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Star, ArrowLeft, Play, Bookmark, Heart,
    Facebook, Twitter, Instagram, Link as LinkIcon, ChevronRight, Users, MessageSquarePlus, Lock
} from 'lucide-react';
import { Button } from '../components/ui';
import { Movie } from '../types';
import { TMDB_IMAGE_BASE, TMDB_BACKDROP_BASE, mockDb } from '../mockDb';
import { fetchTMDB } from '../services/tmdbService';
import { PredictionVault } from '../components/PredictionVault';


interface FullMovieDetails extends Omit<Movie, 'genres'> {
    runtime?: number;
    genres?: { id: number; name: string }[];
    tagline?: string;
    status?: string;
    budget?: number;
    revenue?: number;
    original_language?: string;
    homepage?: string;
    credits?: {
        cast: { id: number; name: string; character: string; profile_path: string | null }[];
        crew: { id: number; name: string; job: string; department: string; profile_path: string | null }[];
    };
    videos?: {
        results: { key: string; name: string; type: string; site: string }[];
    };
    images?: {
        backdrops: { file_path: string }[];
        logos: { file_path: string }[];
        posters: { file_path: string }[];
    };
    release_dates?: {
        results: { iso_3166_1: string; release_dates: { certification: string; type: number }[] }[];
    };
    external_ids?: {
        facebook_id?: string;
        instagram_id?: string;
        twitter_id?: string;
    };
    keywords?: {
        keywords: { id: number; name: string }[];
    };
    recommendations?: {
        results: Movie[];
    };
    // TV Specific
    number_of_seasons?: number;
    number_of_episodes?: number;
    created_by?: { id: number; name: string }[];
    first_air_date?: string;
    name?: string;
    episode_run_time?: number[];
}

export default function MovieDetails() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const location = useLocation();
    const isTv = location.pathname.startsWith('/tv');

    const [details, setDetails] = useState<FullMovieDetails | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [movieStatus, setMovieStatus] = useState<'watched' | 'watchlist' | null>(null);
    const [activeMediaTab, setActiveMediaTab] = useState<'popular' | 'videos' | 'backdrops' | 'posters'>('popular');
    const [isUpdating, setIsUpdating] = useState(false);
    const [existingReview, setExistingReview] = useState<any>(null);
    const [playingVideo, setPlayingVideo] = useState<string | null>(null);
    const [isPredictionVaultOpen, setIsPredictionVaultOpen] = useState(false);
    const [showPredictionToast, setShowPredictionToast] = useState(false);


    useEffect(() => {
        if (id) {
            setLoading(true);
            setError(false);
            const endpoint = isTv ? `/tv/${id}` : `/movie/${id}`;

            // Fetch details with all necessary appends
            fetchTMDB(endpoint, { append_to_response: "credits,videos,images,release_dates,external_ids,keywords,recommendations" })
                .then(data => {
                    setDetails({
                        id: String(data.id),
                        title: isTv ? (data.name) : (data.title),
                        year: isTv
                            ? (data.first_air_date ? parseInt(data.first_air_date.split('-')[0], 10) : undefined)
                            : (data.release_date ? parseInt(data.release_date.split('-')[0], 10) : undefined),
                        poster: data.poster_path ? `${TMDB_IMAGE_BASE}${data.poster_path}` : "",
                        backdrop: data.backdrop_path ? `${TMDB_BACKDROP_BASE}${data.backdrop_path}` : "",
                        synopsis: data.overview,
                        // Rating override for specific movies with missing TMDB data
                        rating: (() => {
                            const baseRating = data.vote_average ? Number((data.vote_average).toFixed(1)) : 0;
                            const title = isTv ? data.name : data.title;
                            // Override "Tere Ishk Mein" (2025) to 53% since TMDB returns 0
                            if (title === "Tere Ishk Mein" && baseRating === 0) return 5.3;
                            return baseRating;
                        })(),
                        media_type: isTv ? 'tv' : 'movie',
                        ...data,
                        runtime: isTv ? (data.episode_run_time?.[0] || 0) : data.runtime,
                    });
                })
                .catch(async (err) => {
                    console.error(`Failed to fetch details as ${isTv ? 'tv' : 'movie'}`, err);

                    // Fallback logic: Try the other media type
                    const fallbackEndpoint = isTv ? `/movie/${id}` : `/tv/${id}`;
                    try {
                        // Just check if it exists by fetching basic details
                        await fetchTMDB(fallbackEndpoint);
                        // If successful, redirect to the correct route
                        console.log(`Redirecting to correct media type: ${isTv ? 'movie' : 'tv'}`);
                        navigate(`/${isTv ? 'movie' : 'tv'}/${id}`, { replace: true });
                    } catch (fallbackErr) {
                        // If both fail, show error
                        console.error("Failed to fetch details (fallback also failed)", fallbackErr);
                        setError(true);
                    }
                })
                .finally(() => setLoading(false));

            mockDb.getUserMovieStatus(id).then(status => setMovieStatus(status));

            mockDb.getMe().then(user => {
                if (user) {
                    mockDb.getUserReviewForMovie(user.id, id).then(review => {
                        setExistingReview(review);
                    });
                }
            });
        }
    }, [id, isTv]);

    const handleToggleStatus = async (status: 'watched' | 'watchlist') => {
        if (!details || isUpdating) return;
        setIsUpdating(true);
        try {
            const libraryMovie: Movie = {
                ...details,
                genres: details.genres?.map((genre) => genre.name),
            };
            await mockDb.toggleUserMovie(libraryMovie, status);
            const newStatus = await mockDb.getUserMovieStatus(details.id);
            setMovieStatus(newStatus);
        } finally {
            setIsUpdating(false);
        }
    };

    if (loading) {
        return (
            <div className="flex min-h-dvh items-center justify-center bg-background">
                <div className="h-12 w-12 animate-spin rounded-full border-2 border-primary/20 border-t-primary"></div>
            </div>
        );
    }

    if (error || !details) {
        return (
            <div className="flex min-h-dvh items-center justify-center bg-background p-4">
                <div className="cinema-card max-w-md p-8 text-center">
                    <h2 className="mb-2 text-xl font-bold text-foreground">Unable to load details</h2>
                    <p className="mb-5 text-sm text-muted-foreground">This title is temporarily out of frame. Try loading it again.</p>
                    <Button onClick={() => window.location.reload()} variant="outline">Retry</Button>
                </div>
            </div>
        );
    }


    // --- Data Processing ---

    // Certification
    const certification = details.release_dates?.results?.find(r => r.iso_3166_1 === 'US')?.release_dates?.find(d => d.certification)?.certification || 'NR';

    // Crew (Director, Writer, Creator)
    const director = details.credits?.crew?.find(c => c.job === 'Director');
    const writers = details.credits?.crew?.filter(c => ['Screenplay', 'Writer', 'Story'].includes(c.job)).slice(0, 2);
    const creators = details.created_by;

    // Format Runtime
    const formatRuntime = (mins?: number) => {
        if (!mins) return '';
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `${h}h ${m}m`;
    };

    // Trailer
    const trailer = details.videos?.results?.find(v => v.type === 'Trailer' && v.site === 'YouTube');

    // Score Color
    const getScoreColor = (score: number) => {
        if (score >= 7) return 'text-green-400 border-green-400';
        if (score >= 4) return 'text-yellow-400 border-yellow-400';
        return 'text-red-400 border-red-400';
    };

    // Check if movie is unreleased (release date > today)
    const releaseDate = details.release_date || details.first_air_date;
    const isUnreleased = releaseDate ? new Date(releaseDate) > new Date() : false;


    return (
        <div className="min-h-dvh bg-background text-foreground">

            {/* --- HERO SECTION --- */}
            <div
                className="relative w-full bg-cover bg-center bg-no-repeat"
                style={{
                    backgroundImage: `url(${details.backdrop})`,
                    backgroundColor: '#0f172a' // Fallback
                }}
            >
                {/* Dark Overlay with Gradient */}
                <div className="absolute inset-0 bg-[#08090d]/82 bg-gradient-to-r from-[#08090d] via-[#08090d]/88 to-[#08090d]/58" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#08090d] via-transparent to-black/20" />

                <div className="relative z-10 mx-auto flex max-w-6xl flex-col items-start gap-8 px-4 py-7 md:flex-row md:gap-10 md:px-6 md:py-14">

                    {/* Poster */}
                    <div className="poster-depth group relative mx-auto w-[min(70vw,280px)] flex-shrink-0 overflow-hidden rounded-2xl border border-white/10 md:mx-0 md:w-[280px]">
                        <img
                            src={details.poster}
                            alt={details.title}
                            className="w-full h-auto object-cover"
                        />
                        {/* Mobile Back Button Overlay */}
                        <div className="absolute top-2 left-2 md:hidden">
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Go back"
                                className="border-white/10 bg-black/50 text-white backdrop-blur-xl hover:bg-black/70"
                                onClick={() => navigate(-1)}
                            >
                                <ArrowLeft className="w-6 h-6" />
                            </Button>
                        </div>
                    </div>

                    {/* Content */}
                    <div className="flex-1 space-y-6 text-white">

                        {/* Title & Facts */}
                        <div>
                            <p className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/55">{isTv ? 'Series spotlight' : 'Film spotlight'}</p>
                            <h1 className="text-3xl font-bold leading-tight md:text-5xl">
                                {details.title}
                                <span className="text-white/60 font-normal ml-2">
                                    ({details.year})
                                </span>
                            </h1>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2 text-sm md:text-base text-white/90">
                                <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/80 backdrop-blur-md">
                                    {certification}
                                </span>

                                <span>{details.release_date || details.first_air_date} (US)</span>

                                <span className="w-1 h-1 bg-white/60 rounded-full" />

                                <div className="flex gap-1">
                                    {details.genres?.map((g, i) => (
                                        <span key={g.id}>
                                            {g.name}{i < (details.genres?.length || 0) - 1 ? ',' : ''}
                                        </span>
                                    ))}
                                </div>

                                <span className="w-1 h-1 bg-white/60 rounded-full" />

                                <span>{formatRuntime(details.runtime)}</span>
                            </div>
                        </div>

                        {/* Actions Row */}
                        <div className="mt-6 flex flex-col items-start gap-6 md:flex-row md:items-center">
                            {/* User Score */}
                            <div className="flex items-center gap-3">
                                <div className={`flex h-14 w-14 items-center justify-center rounded-full border-[3px] ${getScoreColor(details.rating)} bg-black/35 text-lg font-extrabold shadow-lg backdrop-blur-xl`}>
                                    {Math.round(details.rating * 10)}<span className="text-xs -mt-2">%</span>
                                </div>
                                <div className="text-sm font-bold leading-tight w-10 text-white">
                                    User Score
                                </div>
                            </div>

                            {/* Primary Actions - Restored Logic */}
                            <div className="flex flex-wrap items-center gap-2.5">


                                <Button
                                    onClick={() => handleToggleStatus('watchlist')}
                                    disabled={isUpdating}
                                    variant="ghost"
                                    className={`gap-2 font-semibold shadow-lg transition-all ${movieStatus === 'watchlist'
                                        ? 'bg-blue-600 hover:bg-blue-700 text-white border-transparent'
                                        : 'bg-slate-800/80 hover:bg-slate-700/80 text-white backdrop-blur-sm border border-white/10'
                                        } ${isUpdating ? 'opacity-50 cursor-not-allowed' : ''}`}
                                >
                                    {movieStatus === 'watchlist' ? (
                                        <>
                                            <Bookmark className="w-4 h-4 fill-current" />
                                            In Watchlist
                                        </>
                                    ) : (
                                        <>
                                            <Bookmark className="w-4 h-4" />
                                            Add to Watchlist
                                        </>
                                    )}
                                </Button>

                                <Button
                                    onClick={() => handleToggleStatus('watched')}
                                    disabled={isUpdating}
                                    variant="ghost"
                                    className={`gap-2 font-semibold shadow-lg transition-all ${movieStatus === 'watched'
                                        ? 'bg-green-600 hover:bg-green-700 text-white border-transparent'
                                        : 'bg-slate-800/80 hover:bg-slate-700/80 text-white backdrop-blur-sm border border-white/10'
                                        } ${isUpdating ? 'opacity-50 cursor-not-allowed' : ''}`}
                                >
                                    {movieStatus === 'watched' ? (
                                        <>
                                            <Heart className="w-4 h-4 fill-current" />
                                            Watched
                                        </>
                                    ) : (
                                        <>
                                            <Heart className="w-4 h-4" />
                                            Mark as Watched
                                        </>
                                    )}
                                </Button>

                                <Button
                                    onClick={() => navigate('/review', {
                                        state: existingReview
                                            ? { reviewToEdit: existingReview, movie: details }
                                            : { movie: details }
                                    })}
                                    variant="ghost"
                                    className="gap-2 font-semibold shadow-lg transition-all bg-slate-800/80 hover:bg-slate-700/80 text-white backdrop-blur-sm border border-white/10"
                                >
                                    <MessageSquarePlus className="w-4 h-4" />
                                    {existingReview ? 'Edit Review' : 'Review'}
                                </Button>

                                {/* Play Trailer */}
                                {trailer && (
                                    <Button
                                        variant="ghost"
                                        className="gap-2 text-white hover:bg-white/20 hover:text-white"
                                        onClick={() => setPlayingVideo(trailer.key)}
                                    >
                                        <Play className="w-5 h-5 fill-current" />
                                        Play Trailer
                                    </Button>
                                )}

                                {/* Predict Button - Only for unreleased movies */}
                                {isUnreleased && (
                                    <Button
                                        variant="ghost"
                                        className="gap-2 font-semibold shadow-lg transition-all bg-gradient-to-r from-amber-600/80 to-orange-600/80 hover:from-amber-500 hover:to-orange-500 text-white backdrop-blur-sm border border-amber-500/30"
                                        onClick={() => setIsPredictionVaultOpen(true)}
                                    >
                                        <Lock className="w-4 h-4" />
                                        Predict
                                    </Button>
                                )}
                            </div>
                        </div>

                        {/* Tagline */}
                        {details.tagline && (
                            <div className="text-white/70 italic text-lg mt-4">
                                {details.tagline}
                            </div>
                        )}

                        {/* Overview */}
                        <div className="mt-4">
                            <h3 className="text-xl font-bold mb-2">Overview</h3>
                            <p className="text-white/90 leading-relaxed text-sm md:text-base">
                                {details.synopsis}
                            </p>
                        </div>

                        {/* Crew Grid */}
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-y-6 gap-x-4 pt-4">
                            {isTv ? (
                                creators?.map(c => (
                                    <div key={c.id}>
                                        <p className="font-bold text-sm">{c.name}</p>
                                        <p className="text-xs text-white/70">Creator</p>
                                    </div>
                                ))
                            ) : (
                                <>
                                    {director && (
                                        <div>
                                            <p className="font-bold text-sm">{director.name}</p>
                                            <p className="text-xs text-white/70">Director</p>
                                        </div>
                                    )}
                                    {writers?.map(w => (
                                        <div key={w.id}>
                                            <p className="font-bold text-sm">{w.name}</p>
                                            <p className="text-xs text-white/70">{w.job}</p>
                                        </div>
                                    ))}
                                </>
                            )}
                        </div>

                    </div>
                </div>
            </div>


            {/* --- MAIN CONTENT --- */}
            <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 py-10 md:px-6 lg:grid-cols-[1fr_280px]">

                {/* Left Column */}
                <div className="overflow-hidden space-y-10">

                    {/* Top Cast */}
                    <section>
                        <div className="mb-4 flex items-end justify-between">
                            <div>
                                <p className="section-eyebrow mb-2">Faces of the story</p>
                                <h3 className="text-xl font-bold text-foreground">Top billed cast</h3>
                            </div>
                        </div>
                        <div className="flex overflow-x-auto gap-4 pb-4 scrollbar-hide">
                            {details.credits?.cast?.slice(0, 15).map(person => (
                                <div
                                    key={person.id}
                                    className="pressable cinema-card min-w-[138px] w-[138px] cursor-pointer overflow-hidden rounded-2xl"
                                    onClick={() => navigate(`/person/${person.id}`)}
                                >
                                    <div className="h-[175px] w-full bg-muted">
                                        {person.profile_path ? (
                                            <img src={`${TMDB_IMAGE_BASE}${person.profile_path}`} alt={person.name} className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                                                <Users className="w-10 h-10" />
                                            </div>
                                        )}
                                    </div>
                                    <div className="p-3">
                                        <p className="text-sm font-bold leading-tight text-foreground">{person.name}</p>
                                        <p className="mt-1 text-xs leading-tight text-muted-foreground">{person.character}</p>
                                    </div>
                                </div>
                            ))}
                            <div className="min-w-[138px] flex items-center justify-center">
                                <Button variant="ghost" className="gap-1 font-bold text-foreground" onClick={() => { }}>
                                    View More <ChevronRight className="w-4 h-4" />
                                </Button>
                            </div>
                        </div>
                    </section>

                    {/* Media Tabs */}
                    <section>
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex gap-6 border-b border-transparent">
                                <h3 className="text-xl font-bold text-foreground">Media</h3>
                                <div className="no-scrollbar flex max-w-[70vw] gap-4 overflow-x-auto text-sm font-semibold">
                                    <button
                                        className={`pressable whitespace-nowrap border-b-2 pb-1 ${activeMediaTab === 'popular' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
                                        onClick={() => setActiveMediaTab('popular')}
                                    >
                                        Most Popular
                                    </button>
                                    <button
                                        className={`pressable whitespace-nowrap border-b-2 pb-1 ${activeMediaTab === 'videos' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
                                        onClick={() => setActiveMediaTab('videos')}
                                    >
                                        Videos <span className="ml-1 text-muted-foreground">{details.videos?.results.length}</span>
                                    </button>
                                    <button
                                        className={`pressable whitespace-nowrap border-b-2 pb-1 ${activeMediaTab === 'backdrops' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
                                        onClick={() => setActiveMediaTab('backdrops')}
                                    >
                                        Backdrops <span className="ml-1 text-muted-foreground">{details.images?.backdrops.length}</span>
                                    </button>
                                    <button
                                        className={`pressable whitespace-nowrap border-b-2 pb-1 ${activeMediaTab === 'posters' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
                                        onClick={() => setActiveMediaTab('posters')}
                                    >
                                        Posters <span className="ml-1 text-muted-foreground">{details.images?.posters.length}</span>
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="cinema-surface relative flex min-h-[300px] items-center justify-center overflow-hidden rounded-3xl">
                            {/* Simple implementation for now - just showing videos or backdrops based on tab */}
                            {activeMediaTab === 'videos' || activeMediaTab === 'popular' ? (
                                <div className="flex overflow-x-auto gap-4 p-4 w-full scrollbar-hide">
                                    {details.videos?.results.slice(0, 6).map(video => (
                                        <div
                                            key={video.key}
                                            className="poster-depth pressable group relative aspect-video min-w-[280px] cursor-pointer overflow-hidden rounded-2xl md:min-w-[400px]"
                                            onClick={() => setPlayingVideo(video.key)}
                                        >
                                            <img src={`https://img.youtube.com/vi/${video.key}/hqdefault.jpg`} alt={video.name} className="w-full h-full object-cover" />
                                            <div className="absolute inset-0 bg-black/20 group-hover:bg-black/0 transition-colors flex items-center justify-center">
                                                <Play className="w-12 h-12 text-white fill-white opacity-80 group-hover:scale-110 transition-transform" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="flex overflow-x-auto gap-4 p-4 w-full scrollbar-hide">
                                    {details.images?.[activeMediaTab === 'posters' ? 'posters' : 'backdrops']?.slice(0, 10).map((img, i) => (
                                        <div key={i} className={`poster-depth flex-shrink-0 overflow-hidden rounded-2xl ${activeMediaTab === 'posters' ? 'w-[180px] aspect-[2/3]' : 'w-[320px] sm:w-[400px] aspect-video'}`}>
                                            <img src={`${TMDB_IMAGE_BASE}${img.file_path}`} alt="" className="w-full h-full object-cover" />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </section>

                    {/* Recommendations / Collection (Placeholder for now) */}
                    {details.recommendations && details.recommendations.results.length > 0 && (
                        <section>
                            <p className="section-eyebrow mb-2">Keep watching</p>
                            <h3 className="mb-4 text-xl font-bold text-foreground">Recommendations</h3>
                            <div className="flex overflow-x-auto gap-4 pb-4 scrollbar-hide">
                                {details.recommendations.results.slice(0, 10).map(movie => (
                                    <div
                                        key={movie.id}
                                        className="pressable group min-w-[250px] cursor-pointer"
                                        onClick={() => navigate(`/${movie.media_type || 'movie'}/${movie.id}`)}
                                    >
                                        <div className="poster-depth mb-2 aspect-video overflow-hidden rounded-2xl border border-border">
                                            <img
                                                src={movie.backdrop_path ? `${TMDB_BACKDROP_BASE}${movie.backdrop_path}` : `${TMDB_IMAGE_BASE}${movie.poster_path}`}
                                                alt={movie.title}
                                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                            />
                                        </div>
                                        <div className="flex justify-between items-start">
                                            <p className="w-[80%] truncate font-bold text-foreground">{movie.title || (movie as any).name}</p>
                                            <span className="text-sm font-bold text-muted-foreground">{(movie.vote_average * 10).toFixed(0)}%</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                </div>

                {/* Right Sidebar */}
                <aside className="space-y-6">

                    {/* Social Links */}
                    <div className="cinema-surface flex gap-2 rounded-2xl p-3">
                        {details.external_ids?.facebook_id && (
                            <a href={`https://facebook.com/${details.external_ids.facebook_id}`} target="_blank" rel="noreferrer" className="icon-button pressable" title="Visit Facebook">
                                <Facebook className="w-6 h-6" />
                            </a>
                        )}
                        {details.external_ids?.twitter_id && (
                            <a href={`https://twitter.com/${details.external_ids.twitter_id}`} target="_blank" rel="noreferrer" className="icon-button pressable" title="Visit Twitter">
                                <Twitter className="w-6 h-6" />
                            </a>
                        )}
                        {details.external_ids?.instagram_id && (
                            <a href={`https://instagram.com/${details.external_ids.instagram_id}`} target="_blank" rel="noreferrer" className="icon-button pressable" title="Visit Instagram">
                                <Instagram className="w-6 h-6" />
                            </a>
                        )}
                        {details.homepage && (
                            <a href={details.homepage} target="_blank" rel="noreferrer" className="icon-button pressable" title="Visit Homepage">
                                <LinkIcon className="w-6 h-6" />
                            </a>
                        )}
                    </div>

                    {/* Facts */}
                    <div className="cinema-card space-y-4 p-5">
                        <div>
                            <h4 className="section-eyebrow mb-1.5">Status</h4>
                            <p className="font-semibold text-foreground">{details.status}</p>
                        </div>
                        <div>
                            <h4 className="section-eyebrow mb-1.5">Original language</h4>
                            <p className="font-semibold uppercase text-foreground">{details.original_language}</p>
                        </div>
                        {details.budget && details.budget > 0 ? (
                            <div>
                                <h4 className="section-eyebrow mb-1.5">Budget</h4>
                                <p className="font-semibold text-foreground">${details.budget.toLocaleString()}</p>
                            </div>
                        ) : null}
                        {details.revenue && details.revenue > 0 ? (
                            <div>
                                <h4 className="section-eyebrow mb-1.5">Revenue</h4>
                                <p className="font-semibold text-foreground">${details.revenue.toLocaleString()}</p>
                            </div>
                        ) : null}
                    </div>

                    {/* Keywords */}
                    {details.keywords?.keywords && details.keywords.keywords.length > 0 && (
                        <div>
                            <h4 className="section-eyebrow mb-3">Keywords</h4>
                            <div className="flex flex-wrap gap-2">
                                {details.keywords.keywords.map(k => (
                                    <span key={k.id} className="rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                                        {k.name}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}

                </aside>
            </div>

            {/* Video Player Modal */}
            {playingVideo && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4" onClick={() => setPlayingVideo(null)}>
                    <div className="relative w-full max-w-5xl aspect-video bg-black rounded-2xl overflow-hidden shadow-2xl">
                        <iframe
                            width="100%"
                            height="100%"
                            src={`https://www.youtube.com/embed/${playingVideo}?autoplay=1`}
                            title="YouTube video player"
                            frameBorder="0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                        ></iframe>
                        <button
                            aria-label="Close trailer"
                            className="pressable absolute right-4 top-4 rounded-full border border-white/10 bg-black/50 p-2.5 text-white backdrop-blur-md hover:bg-black/70"
                            onClick={(e) => {
                                e.stopPropagation();
                                setPlayingVideo(null);
                            }}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                        </button>
                    </div>
                </div>
            )}

            {/* Prediction Vault Modal */}
            <PredictionVault
                isOpen={isPredictionVaultOpen}
                onClose={() => setIsPredictionVaultOpen(false)}
                movie={{
                    id: details.id,
                    title: details.title || '',
                    poster: details.poster,
                    release_date: releaseDate
                }}
                onSuccess={() => {
                    setShowPredictionToast(true);
                    setTimeout(() => setShowPredictionToast(false), 3000);
                }}
            />

            {/* Prediction Toast */}
            {showPredictionToast && (
                <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 animate-in fade-in slide-in-from-bottom-4">
                    <div className="flex items-center gap-3 bg-gradient-to-r from-green-600 to-emerald-600 text-white px-5 py-3 rounded-xl shadow-lg shadow-green-500/30">
                        <Lock className="w-5 h-5" />
                        <span className="font-medium">Prediction locked! Watch or review to reveal.</span>
                    </div>
                </div>
            )}

        </div>
    );

}
