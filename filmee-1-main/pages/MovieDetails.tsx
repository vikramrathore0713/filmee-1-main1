import {MoviePredictEntry} from '../components/predict/MoviePredictEntry';
import {MovieBoxOfficeLink} from '../components/movie-details/MovieBoxOfficeLink';
import { useOpenReview } from '../components/ReviewNavigation';
import { useRouteVisible, useRouteVisibleRef } from '../components/RouteVisibility';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
    ArrowLeft,
    Bookmark,
    CircleCheckBig,
    ChevronDown,
    ChevronRight,
    Eye,
    Globe2,
    LoaderCircle,
    Lock,
    LockKeyhole,
    MessageSquareText,
    Play,
    Projector,
    Share2,
    Sparkles,
} from 'lucide-react';

import { MovieCastRail } from '../components/movie-details/MovieCastRail';
import { MovieInterestButton } from '../components/movie-details/MovieInterestButton';
import { subscribeMovieInterests, type MovieInterestState } from '../services/movieInterestSubscription';
import { BookMyShowInterests } from '../components/movie-details/BookMyShowInterests';
import { createMovieInterestBurst, MovieInterestTicket, type MovieInterestBurst } from '../components/movie-details/MovieInterestTicket';
import { MovieMediaSection, type MovieMediaPhoto } from '../components/movie-details/MovieMediaSection';
import { MovieReviewsSection } from '../components/movie-details/MovieReviewsSection';
import { MovieTrailerDialog } from '../components/movie-details/MovieTrailerDialog';
import { useMovieLibraryStatus } from '../utils/useMovieLibraryStatus';
import { navigateBackOrHome } from '../utils/navigation';
import { PredictionVault } from '../components/PredictionVault';
import { useAuth } from '../components/AuthProvider';
import { showAppConfirm } from '../components/NetworkProvider';
import { Button, Modal, ModalContent } from '../components/ui';
import { TMDB_BACKDROP_BASE, TMDB_IMAGE_BASE, mockDb } from '../mockDb';
import { fetchTMDB, readTMDBCache, MOVIE_DETAILS_PARAMS } from '../services/tmdbService';
import { getWeeklyExperienceMovie } from '../services/experienceService';
import type { Movie, Review } from '../types';
import { isFutureCalendarDate } from '../utils/dateUtils';
import { prepareTitleMedia } from '../utils/movieMedia';
import { resolveMovieRelease } from '../utils/movieRelease';
import { haptic } from '../utils/haptics';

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
        results: { iso_3166_1: string; release_dates: { certification: string; type: number; release_date?: string }[] }[];
    };
    content_ratings?: {
        results: { iso_3166_1: string; rating: string }[];
    };
    external_ids?: {
        facebook_id?: string;
        instagram_id?: string;
        twitter_id?: string;
    };
    keywords?: {
        keywords?: { id: number; name: string }[];
        results?: { id: number; name: string }[];
    };
    recommendations?: { results: Movie[] };
    number_of_seasons?: number;
    number_of_episodes?: number;
    created_by?: { id: number; name: string }[];
    first_air_date?: string;
    name?: string;
    episode_run_time?: number[];
}

interface ActionButtonProps {
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    selected?: boolean;
    disabled?: boolean;
    busy?: boolean;
}

function ActionButton({ label, icon, onClick, selected, disabled, busy }: ActionButtonProps) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-pressed={selected}
            aria-busy={busy || undefined}
            className={`pressable group relative flex min-h-[74px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60 ${
                disabled ? 'text-muted-foreground' : selected ? 'text-foreground' : 'text-muted-foreground hover:bg-muted/45 hover:text-foreground'
            }`}
        >
            <span className="flex h-9 w-9 items-center justify-center rounded-full transition-transform duration-150 group-hover:scale-110" aria-hidden="true">
                {busy ? <LoaderCircle className="h-[18px] w-[18px] animate-spin motion-reduce:animate-none" /> : icon}
            </span>
            <span className={`w-full truncate text-[11px] leading-none sm:text-xs ${selected ? 'font-extrabold' : 'font-bold'}`}>{label}</span>
        </button>
    );
}

function formatRuntime(minutes?: number) {
    if (!minutes) return '';
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return hours ? `${hours}h ${remainingMinutes}m` : `${remainingMinutes}m`;
}

function formatMoney(value?: number) {
    if (!value) return null;
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    }).format(value);
}

function normalizeMovieDetails(raw: any, isTv: boolean): FullMovieDetails {
    const data = prepareTitleMedia(raw, isTv);
    const normalizedRating = data.vote_average ? Number(data.vote_average.toFixed(1)) : 0;
    const normalizedTitle = isTv ? data.name : data.title;
    const release = isTv ? null : resolveMovieRelease(raw);
    const releaseDate = isTv ? data.first_air_date : release?.releaseDate;
    return {
        ...data,
        id: String(data.id),
        title: normalizedTitle,
        release_date: isTv ? data.release_date : releaseDate,
        releasePending: Boolean(release?.isUnreleased && !releaseDate),
        year: releaseDate ? parseInt(releaseDate.split('-')[0], 10) : undefined,
        poster: data.poster_path ? `${TMDB_IMAGE_BASE}${data.poster_path}` : '',
        backdrop: data.backdrop_path ? `${TMDB_BACKDROP_BASE}${data.backdrop_path}` : '',
        synopsis: data.overview,
        rating: normalizedTitle === 'Tere Ishk Mein' && normalizedRating === 0 ? 5.3 : normalizedRating,
        media_type: isTv ? 'tv' : 'movie',
        runtime: isTv ? (data.episode_run_time?.[0] || 0) : data.runtime,
    };
}

export default function MovieDetails() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const routeVisibleRef = useRouteVisibleRef();
    const routeVisible = useRouteVisible();
    const openReviewPage = useOpenReview();
    const location = useLocation();
    const { user, loading: authLoading } = useAuth();
    const isTv = location.pathname.startsWith('/tv');
    const candidate = location.state?.titleSeed as Movie | undefined;
    const seed: FullMovieDetails | null = candidate && String(candidate.id) === id && candidate.media_type === (isTv ? 'tv' : 'movie')
        ? {...candidate, genres: candidate.genres?.map((name, index) => ({id: index, name}))} : null;

    const [details, setDetails] = useState<FullMovieDetails | null>(() => {
        const cached = readTMDBCache(`/${isTv ? 'tv' : 'movie'}/${id}`, MOVIE_DETAILS_PARAMS);
        return cached ? normalizeMovieDetails(cached, isTv) : seed;
    });
    const [loading, setLoading] = useState(() => !seed && !readTMDBCache(`/${isTv ? 'tv' : 'movie'}/${id}`, MOVIE_DETAILS_PARAMS));
    const [seededOnly, setSeededOnly] = useState(() => Boolean(seed && !readTMDBCache(`/${isTv ? 'tv' : 'movie'}/${id}`, MOVIE_DETAILS_PARAMS)));
    const [error, setError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);
    const detailsRef = useRef(details);
    detailsRef.current = details;
    const detailsIdentity = useRef<string | undefined>(undefined);
    useNetworkRevalidation(() => setRetryCount(count => count + 1));
    const { status: movieStatus, message: libraryMessage, toggle: toggleLibrary } = useMovieLibraryStatus(id, user?.id, !authLoading);
    const [interestState, setInterestState] = useState({ interested: false, count: 0 });
    const [interestBurst, setInterestBurst] = useState<MovieInterestBurst | null>(null);
    const interestBurstSequence = useRef(0);
    const clearInterestBurst = useCallback(() => setInterestBurst(null), []);
    const interestSession = useRef({
        state: { interested: false, count: 0 },
        liveState: null as MovieInterestState | null,
        pending: new Set<number>(),
        revision: 0,
        confirmedRevision: 0,
        confirmedInterested: false,
    });
    const [existingReview, setExistingReview] = useState<Review | null>(null);
    const [movieReviews, setMovieReviews] = useState<Review[]>([]);
    const [playingVideo, setPlayingVideo] = useState<string | null>(null);
    const [selectedPhoto, setSelectedPhoto] = useState<MovieMediaPhoto | null>(null);
    const [overviewExpanded, setOverviewExpanded] = useState(false);
    const [isPredictionVaultOpen, setIsPredictionVaultOpen] = useState(false);
    const [showPredictionToast, setShowPredictionToast] = useState(false);
    const [feedbackMessage, setFeedbackMessage] = useState('');
    const [experienceMovieId, setExperienceMovieId] = useState<string | null>(null);
    const hasExperience = !isTv && experienceMovieId === id;

    useEffect(clearInterestBurst, [id, isTv, user?.id, routeVisible, clearInterestBurst]);

    useEffect(() => {
        setExperienceMovieId(null);
        if (!id || isTv) return;
        const controller = new AbortController();
        void getWeeklyExperienceMovie(id, controller.signal)
            .then((movie) => {
                if (!controller.signal.aborted) setExperienceMovieId(movie ? id : null);
            })
            .catch(() => undefined);
        return () => controller.abort();
    }, [id, isTv]);

    useEffect(() => {
        if (libraryMessage) setFeedbackMessage(libraryMessage);
    }, [libraryMessage]);

    useEffect(() => {
        if (!feedbackMessage) return;
        const timer = window.setTimeout(() => setFeedbackMessage(''), 2600);
        return () => window.clearTimeout(timer);
    }, [feedbackMessage]);

    useEffect(() => {
        const session = {
            state: { interested: false, count: 0 },
            liveState: null as MovieInterestState | null,
            pending: new Set<number>(),
            revision: 0,
            confirmedRevision: 0,
            confirmedInterested: false,
        };
        interestSession.current = session;
        setInterestState(session.state);
        let active = true;
        if (id && !isTv && !authLoading) {
            void mockDb.getMovieInterestState(id).then(state => {
                if (!active || session.revision !== 0 || session.liveState) return;
                session.state = state;
                session.confirmedInterested = state.interested;
                setInterestState(state);
            }).catch(() => undefined);
        }
        return () => {
            active = false;
            // Pending acknowledgements belong to this title and viewer only.
            if (interestSession.current === session) {
                interestSession.current = { ...session };
            }
        };
    }, [id, isTv, user?.id, authLoading]);

    useEffect(() => {
        if (!id || isTv || authLoading || !routeVisible) return;
        const session = interestSession.current;
        return subscribeMovieInterests([id], user?.id, states => {
            const state = states[id];
            if (!state || interestSession.current !== session) return;
            session.liveState = state;
            // Preserve in-flight optimistic actions and the existing ordered saves.
            if (session.pending.size) return;
            session.state = state;
            session.confirmedInterested = state.interested;
            setInterestState(state);
        }, () => { /* The existing one-shot read remains available on this page. */ });
    }, [id, isTv, user?.id, authLoading, routeVisible]);

    useEffect(() => {
        if (!id) return;

        const controller = new AbortController();
        let active = true;
        const endpoint = isTv ? `/tv/${id}` : `/movie/${id}`;

        const cached = readTMDBCache(endpoint, MOVIE_DETAILS_PARAMS);
        const retained = detailsRef.current?.id === id && detailsRef.current.media_type === (isTv ? 'tv' : 'movie') ? detailsRef.current : null;
        const changedTitle = detailsIdentity.current !== endpoint;
        detailsIdentity.current = endpoint;
        setLoading(!cached && !retained && !seed);
        if (cached) setSeededOnly(false);
        else if (!retained) setSeededOnly(Boolean(seed));
        setError(false);
        setDetails(cached ? normalizeMovieDetails(cached, isTv) : retained ?? seed);
        if (changedTitle) {
            setFeedbackMessage('');
            setExistingReview(null);
            setMovieReviews([]);
            setPlayingVideo(null);
            setSelectedPhoto(null);
            setOverviewExpanded(false);
        }

        fetchTMDB(endpoint, MOVIE_DETAILS_PARAMS, controller.signal)
            .then(data => {
                if (!active) return;
                setDetails(normalizeMovieDetails(data, isTv));
                setSeededOnly(false);
            })
            .catch(async tmdbError => {
                if (!active || controller.signal.aborted) return;
                console.error(`Failed to fetch details as ${isTv ? 'tv' : 'movie'}`, tmdbError);
                try {
                    await fetchTMDB(isTv ? `/movie/${id}` : `/tv/${id}`, {}, controller.signal);
                    if (active && routeVisibleRef.current) navigate(`/${isTv ? 'movie' : 'tv'}/${id}`, { replace: true });
                } catch (fallbackError) {
                    if (controller.signal.aborted) return;
                    console.error('Failed to fetch details using either media type', fallbackError);
                    if (active) setError(!cached && !retained && !seed);
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        mockDb.getMovieReviews(id)
            .then(reviews => {
                if (active) setMovieReviews(reviews.filter(review => !review.isRetweet));
            })
            .catch(reviewError => console.error('Failed to load movie reviews', reviewError));

        mockDb.getMe().then(user => {
            if (!active || !user) return;
            return mockDb.getUserReviewForMovie(user.id, id, isTv ? 'tv' : 'movie').then(review => {
                if (active) setExistingReview(review);
            });
        }).catch(() => undefined);

        return () => {
            active = false;
            controller.abort();
        };
    }, [id, isTv, navigate, retryCount]);

    // A retained page may outlive the TMDB cache. Recheck only the public
    // title on return, leaving the current page and account actions intact.
    const wasVisible = useRef(routeVisible);
    useEffect(() => {
        const returning = !wasVisible.current;
        wasVisible.current = routeVisible;
        if (!routeVisible || !id) return;
        const controller = new AbortController();
        const endpoint = `/${isTv ? 'tv' : 'movie'}/${id}`;
        const resume = () => {
            if (document.hidden || detailsRef.current?.id !== id) return;
            fetchTMDB(endpoint, MOVIE_DETAILS_PARAMS, controller.signal).then(data => {
                if (controller.signal.aborted || String(data.id) !== id) return;
                setDetails(normalizeMovieDetails(data, isTv));
                setSeededOnly(false);
                setError(false);
            }).catch(() => { /* Keep the last loaded details while offline. */ });
        };
        if (returning) resume();
        document.addEventListener('visibilitychange', resume);
        return () => {
            controller.abort();
            document.removeEventListener('visibilitychange', resume);
        };
    }, [id, isTv, routeVisible]);

    const promptForSignIn = async (action: string) => {
        const accepted = await showAppConfirm({
            title: `Sign in to ${action}`,
            message: `Create or sign in to your Filmee account, then you will return to ${details?.title || 'this title'}.`,
            confirmLabel: 'Sign in',
            cancelLabel: 'Not now',
        });

        if (accepted) {
            navigate('/login', {
                state: { from: `${location.pathname}${location.search}${location.hash}` },
            });
        }
        return accepted;
    };

    const handleToggleStatus = async (status: 'watched' | 'watchlist') => {
        if (!details || authLoading) return;
        if (!user) {
            await promptForSignIn(status === 'watched' ? 'mark titles as watched' : 'build your watchlist');
            return;
        }
        await toggleLibrary({ ...details, genres: details.genres?.map(genre => genre.name) }, status);
    };

    const handleReviewAction = async () => {
        if (!details) return;
        if (!user) {
            await promptForSignIn('write a review');
            return;
        }

        navigate('/review', {
            state: existingReview ? { reviewToEdit: existingReview, movie: details } : { movie: details },
        });
    };

    const handlePredictionAction = async () => {
        if (!user) {
            await promptForSignIn('lock in a prediction');
            return;
        }
        setIsPredictionVaultOpen(true);
    };

    const handleInterestAction = async (event: React.MouseEvent<HTMLButtonElement>) => {
        if (!details || authLoading || isTv) return;
        if (!user) {
            await promptForSignIn('follow upcoming movies');
            return;
        }

        const session = interestSession.current;
        const origin = event.currentTarget;
        const previous = session.state;
        const nextInterested = !previous.interested;
        const revision = ++session.revision;
        session.pending.add(revision);
        haptic('lightImpact');
        session.state = {
            interested: nextInterested,
            count: Math.max(0, previous.count + (nextInterested ? 1 : -1)),
        };
        setInterestState(session.state);
        setFeedbackMessage('');
        clearInterestBurst();

        try {
            await mockDb.setMovieInterest({
                ...details,
                genres: details.genres?.map(genre => genre.name),
            }, nextInterested);
            if (interestSession.current !== session) return;
            if (revision > session.confirmedRevision) {
                session.confirmedRevision = revision;
                session.confirmedInterested = nextInterested;
            }
            if (session.revision === revision) {
                setFeedbackMessage(nextInterested ? 'Added to your interests' : 'Removed from your interests');
                if (nextInterested && routeVisibleRef.current) {
                    setInterestBurst(createMovieInterestBurst(origin, ++interestBurstSequence.current));
                }
            }
        } catch (interestError) {
            console.error('Failed to update movie interest', interestError);
            if (interestSession.current !== session || session.revision !== revision) return;
            session.state = {
                interested: session.confirmedInterested,
                count: Math.max(0, session.state.count + (session.state.interested === session.confirmedInterested
                    ? 0 : session.confirmedInterested ? 1 : -1)),
            };
            setInterestState(session.state);
            setFeedbackMessage('That interest could not be saved. Please try again.');
        } finally {
            session.pending.delete(revision);
            if (interestSession.current === session && !session.pending.size && session.liveState?.interested === session.state.interested) {
                session.state = session.liveState;
                setInterestState(session.state);
            }
        }
    };

    const handleShare = async () => {
        if (!details) return;
        const shareData = {
            title: details.title,
            text: `Check out ${details.title} on Filmee`,
            url: window.location.href,
        };

        try {
            if (navigator.share) await navigator.share(shareData);
            else {
                await navigator.clipboard.writeText(window.location.href);
                setFeedbackMessage('Link copied');
            }
        } catch (shareError) {
            if ((shareError as DOMException).name !== 'AbortError') setFeedbackMessage('Unable to share this title');
        }
    };

    if (loading) {
        return (
            <div className="min-h-dvh bg-background text-foreground" role="status" aria-label="Loading movie details">
                <div className="h-[410px] animate-pulse bg-muted motion-reduce:animate-none sm:h-[520px]" />
                <div className="mx-auto max-w-6xl px-4 py-6">
                    <div className="h-20 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />
                    <div className="mt-10 h-44 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />
                </div>
            </div>
        );
    }

    if ((error && !seed) || !details) {
        return (
            <div className="flex min-h-dvh items-center justify-center bg-background p-4 text-foreground">
                <div className="cinema-card max-w-md p-8 text-center">
                    <h1 className="mb-2 text-xl font-bold">Unable to load details</h1>
                    <p className="mb-5 text-sm text-muted-foreground">This title is temporarily out of frame. Try loading it again.</p>
                    <Button onClick={() => setRetryCount(count => count + 1)} variant="outline">Retry</Button>
                </div>
            </div>
        );
    }

    const releaseDate = details.release_date || details.first_air_date;
    const isUnreleased = isTv ? isFutureCalendarDate(releaseDate) : resolveMovieRelease(details).isUnreleased;
    const certification = isTv
        ? details.content_ratings?.results?.find(result => result.iso_3166_1 === 'US')?.rating || 'NR'
        : details.release_dates?.results
            ?.find(result => result.iso_3166_1 === 'US')
            ?.release_dates.find(item => item.certification)?.certification || 'NR';
    const director = details.credits?.crew?.find(member => member.job === 'Director');
    const writers = details.credits?.crew
        ?.filter(member => ['Screenplay', 'Writer', 'Story'].includes(member.job))
        .filter((member, index, collection) => collection.findIndex(item => item.id === member.id) === index)
        .slice(0, 2);
    const creators = details.created_by?.slice(0, 2);
    const mediaVideos = details.videos?.results || [];
    const trailer = mediaVideos[0];
    const keywords = details.keywords?.keywords || details.keywords?.results || [];
    const cast = (details.credits?.cast || []).map(member => ({
        id: member.id,
        name: member.name,
        character: member.character,
        imageUrl: member.profile_path ? `${TMDB_IMAGE_BASE}${member.profile_path}` : null,
    }));
    const mediaPhotos: MovieMediaPhoto[] = [
        ...(details.images?.backdrops || []).map((image, index) => ({
            id: `backdrop-${index}-${image.file_path}`,
            imageUrl: `${TMDB_BACKDROP_BASE}${image.file_path}`,
            alt: `${details.title} backdrop ${index + 1}`,
            orientation: 'landscape' as const,
            kind: 'backdrop' as const,
        })),
        ...(details.images?.posters || []).map((image, index) => ({
            id: `poster-${index}-${image.file_path}`,
            imageUrl: `${TMDB_IMAGE_BASE}${image.file_path}`,
            alt: `${details.title} poster ${index + 1}`,
            orientation: 'portrait' as const,
            kind: 'poster' as const,
        })),
    ];
    const hasMedia = mediaVideos.length > 0 || mediaPhotos.length > 0;
    const overviewNeedsExpansion = (details.synopsis?.length || 0) > 260;
    const displayedGenres = details.genres?.slice(0, 2) || [];
    const runtime = formatRuntime(details.runtime);
    const externalLinks = [
        details.homepage ? { label: 'Official site', href: details.homepage } : null,
        details.external_ids?.instagram_id ? { label: 'Instagram', href: `https://instagram.com/${details.external_ids.instagram_id}` } : null,
        details.external_ids?.twitter_id ? { label: 'X / Twitter', href: `https://x.com/${details.external_ids.twitter_id}` } : null,
        details.external_ids?.facebook_id ? { label: 'Facebook', href: `https://facebook.com/${details.external_ids.facebook_id}` } : null,
    ].filter((link): link is { label: string; href: string } => Boolean(link));
    const navItems = [
        { id: 'about', label: 'About', visible: true },
        { id: 'cast', label: 'Cast', visible: cast.length > 0 },
        { id: 'reviews', label: 'Reviews', visible: movieReviews.length > 0 },
        { id: 'media', label: 'Media', visible: hasMedia },
        { id: 'details', label: 'Details', visible: true },
    ].filter(item => item.visible);

    return (
        <div className="min-h-dvh overflow-x-clip bg-background pb-[max(2rem,env(safe-area-inset-bottom))] text-foreground">
            {error && seed && <p role="status" className="relative z-10 bg-card px-4 py-3 text-sm text-muted-foreground">Additional title details could not be loaded.</p>}
            <header className="pointer-events-none absolute inset-x-0 top-0 z-50 pt-[env(safe-area-inset-top)]">
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-3 sm:px-6">
                    <button
                        type="button"
                        onClick={() => navigateBackOrHome(navigate)}
                        aria-label="Go back"
                        className="pressable pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white shadow-lg backdrop-blur-xl outline-none hover:bg-black/65 focus-visible:ring-2 focus-visible:ring-white"
                    >
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={handleShare}
                        aria-label={`Share ${details.title}`}
                        className="pressable pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white shadow-lg backdrop-blur-xl outline-none hover:bg-black/65 focus-visible:ring-2 focus-visible:ring-white"
                    >
                        <Share2 className="h-[18px] w-[18px]" aria-hidden="true" />
                    </button>
                </div>
            </header>

            <section className="relative overflow-hidden bg-[#07080c] text-white">
                <div className="relative min-h-[410px] sm:min-h-[520px]">
                    {details.backdrop ? (
                        <img
                            src={details.backdrop}
                            alt=""
                            fetchPriority="high"
                            className="absolute inset-0 h-full w-full object-cover object-center"
                        />
                    ) : (
                        <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-950 to-black" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/15 to-[#07080c]" />
                    <div className="absolute inset-0 bg-gradient-to-r from-black/30 via-transparent to-black/10" />

                    {trailer ? (
                        <button
                            type="button"
                            onClick={() => setPlayingVideo(trailer.key)}
                            aria-label={`Play ${details.title} trailer`}
                            className="pressable absolute z-10 left-1/2 top-[42%] flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/35 bg-black/35 text-white shadow-2xl backdrop-blur-xl outline-none hover:scale-105 hover:bg-black/55 focus-visible:ring-2 focus-visible:ring-white sm:h-16 sm:w-16"
                        >
                            <Play className="ml-1 h-6 w-6 fill-current sm:h-7 sm:w-7" aria-hidden="true" />
                        </button>
                    ) : null}

                    <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-4 pb-5 sm:px-6 sm:pb-8">
                        <div className="flex items-end gap-4 sm:gap-7">
                            <div className="poster-depth aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-white/10 shadow-2xl sm:w-40 sm:rounded-2xl md:w-48">
                                {details.poster ? (
                                    <img src={details.poster} alt={`${details.title} poster`} className="h-full w-full object-cover" />
                                ) : (
                                    <span className="flex h-full w-full items-center justify-center text-white/50"><Sparkles className="h-8 w-8" /></span>
                                )}
                            </div>

                            <div className="min-w-0 flex-1 pb-0.5 sm:pb-2">
                                <h1 className="line-clamp-2 text-[clamp(1.55rem,7.4vw,2.25rem)] font-extrabold leading-[1.02] tracking-[-0.045em] sm:text-5xl md:text-6xl">
                                    {details.title}
                                </h1>
                                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-white/75 sm:mt-3 sm:text-sm">
                                    {details.year ? <span>{details.year}</span> : null}
                                    <span aria-hidden="true">·</span>
                                    <span>{certification}</span>
                                    {runtime ? <><span aria-hidden="true">·</span><span>{runtime}</span></> : null}
                                    {isTv && details.number_of_seasons ? <><span aria-hidden="true">·</span><span>{details.number_of_seasons} season{details.number_of_seasons === 1 ? '' : 's'}</span></> : null}
                                </div>
                                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                    {typeof details.rating === 'number' && details.rating > 0 ? (
                                        <span
                                            className="inline-flex h-7 items-center rounded-full border border-white/15 bg-black/30 px-2.5 text-xs font-extrabold tabular-nums text-white backdrop-blur-md"
                                            aria-label={`Score ${Math.round(details.rating * 10)} percent`}
                                        >
                                            {Math.round(details.rating * 10)}%
                                        </span>
                                    ) : null}
                                    {displayedGenres.map(genre => (
                                        <span key={genre.id} className="hidden h-7 items-center rounded-full border border-white/15 bg-black/25 px-2.5 text-[11px] font-semibold text-white/75 backdrop-blur-md min-[360px]:inline-flex">
                                            {genre.name}
                                        </span>
                                    ))}
                                </div>
                                {(director || creators?.length) ? (
                                    <p className="mt-2.5 truncate text-xs text-white/60 sm:text-sm">
                                        {isTv ? 'Created by ' : 'Directed by '}
                                        <span className="font-bold text-white/85">{isTv ? creators?.map(creator => creator.name).join(', ') : director?.name}</span>
                                    </p>
                                ) : null}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {!isTv && id && <MovieBoxOfficeLink navigate={navigate} movieId={id} />}
            <section className="border-b border-border bg-background" aria-label="Movie actions">
                <div className={`mx-auto grid max-w-2xl px-2 py-1.5 ${trailer ? (hasExperience ? 'grid-cols-5' : 'grid-cols-4') : (hasExperience ? 'grid-cols-4' : 'grid-cols-3')}`}>
                    <ActionButton
                        label="Watched"
                        icon={movieStatus === 'watched'
                            ? <CircleCheckBig className="h-[19px] w-[19px]" strokeWidth={2.2} />
                            : <Eye className="h-[19px] w-[19px]" strokeWidth={1.8} />}
                        selected={movieStatus === 'watched'}
                        disabled={seededOnly || isUnreleased || authLoading}
                        onClick={() => handleToggleStatus('watched')}
                    />
                    <ActionButton
                        label="Watchlist"
                        icon={<Bookmark className={`h-[19px] w-[19px] ${movieStatus === 'watchlist' ? 'fill-current' : ''}`} strokeWidth={1.8} />}
                        selected={movieStatus === 'watchlist'}
                        disabled={seededOnly || authLoading}
                        onClick={() => handleToggleStatus('watchlist')}
                    />
                    {hasExperience ? (
                        <ActionButton
                            label="Experience"
                            icon={<Projector className="h-[18px] w-[18px]" />}
                            onClick={() => navigate(`/movie/${id}/experience`)}
                        />
                    ) : null}
                    <ActionButton
                        label={existingReview ? 'Edit review' : 'Review'}
                        icon={<MessageSquareText className="h-[19px] w-[19px]" strokeWidth={1.8} />}
                        disabled={seededOnly || isUnreleased || authLoading}
                        onClick={handleReviewAction}
                    />
                    {trailer ? (
                        <ActionButton
                            label="Trailer"
                            icon={<Play className="ml-0.5 h-[18px] w-[18px] fill-current" />}
                            onClick={() => setPlayingVideo(trailer.key)}
                        />
                    ) : null}
                </div>
                {isUnreleased ? (
                    <div className="movie-interest-actions mx-auto max-w-2xl px-4 pb-3">
                        <div className={`movie-interest-action-row ${isTv ? 'movie-interest-action-row-single' : ''}`}>
                            {!isTv ? (
                                <MovieInterestButton
                                    key={`${user?.id ?? 'guest'}:${id}`}
                                    count={interestState.count}
                                    interested={interestState.interested}
                                    actionRevision={interestSession.current.revision}
                                    disabled={seededOnly || authLoading}
                                    onClick={handleInterestAction}
                                />
                            ) : null}
                            <button
                                type="button"
                                onClick={handlePredictionAction}
                                disabled={seededOnly || authLoading}
                                aria-busy={authLoading}
                                className="movie-prediction-button pressable"
                            >
                                <LockKeyhole className="movie-prediction-icon" aria-hidden="true" />
                                Lock prediction
                            </button>
                        </div>
                        {!isTv ? <><BookMyShowInterests movieId={String(details.id)} releaseDate={details.release_date} /><MoviePredictEntry movieId={String(details.id)}/></> : null}
                    </div>
                ) : null}
            </section>

            <nav className="sticky top-0 z-40 border-b border-border/80 bg-background/92 pt-[env(safe-area-inset-top)] backdrop-blur-xl" aria-label="Movie sections">
                <div className="mx-auto flex max-w-6xl items-center gap-1 px-2 py-1.5 sm:px-4">
                    <button
                        type="button"
                        onClick={() => navigateBackOrHome(navigate)}
                        aria-label="Go back"
                        className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <div className="no-scrollbar flex min-w-0 flex-1 gap-0.5 overflow-x-auto [scrollbar-width:none]">
                        {navItems.map(item => (
                            <a
                                key={item.id}
                                href={`#${item.id}`}
                                className="pressable inline-flex min-h-10 shrink-0 items-center rounded-full px-3 text-xs font-bold text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                {item.label}
                            </a>
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={handleShare}
                        aria-label={`Share ${details.title}`}
                        className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <Share2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
            </nav>

            <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
                <div className="mx-auto max-w-4xl space-y-10 sm:space-y-14">
                    <section id="about" className="scroll-mt-24" aria-labelledby="about-heading">
                        <div className="flex items-center justify-between gap-4">
                            <h2 id="about-heading" className="text-xl font-extrabold tracking-[-0.025em] sm:text-2xl">About</h2>
                        </div>
                        {details.tagline ? <p className="mt-3 text-base font-medium italic text-muted-foreground sm:text-lg">{details.tagline}</p> : null}
                        {details.synopsis ? (
                            <div className="mt-3">
                                <p className={`text-[15px] leading-7 text-foreground/85 sm:text-base ${overviewExpanded ? '' : 'line-clamp-4'}`}>
                                    {details.synopsis}
                                </p>
                                {overviewNeedsExpansion ? (
                                    <button
                                        type="button"
                                        onClick={() => setOverviewExpanded(expanded => !expanded)}
                                        className="pressable mt-2 min-h-10 rounded-lg pr-3 text-sm font-bold text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        {overviewExpanded ? 'Show less' : 'Read more'}
                                    </button>
                                ) : null}
                            </div>
                        ) : null}

                        {(director || creators?.length || writers?.length) ? (
                            <dl className="mt-6 grid grid-cols-2 gap-x-5 gap-y-4 border-t border-border pt-5 sm:grid-cols-3">
                                {(director || creators?.length) ? (
                                    <div>
                                        <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{isTv ? 'Created by' : 'Director'}</dt>
                                        <dd className="mt-1 text-sm font-bold">{isTv ? creators?.map(creator => creator.name).join(', ') : director?.name}</dd>
                                    </div>
                                ) : null}
                                {writers?.map(writer => (
                                    <div key={`${writer.id}-${writer.job}`}>
                                        <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{writer.job}</dt>
                                        <dd className="mt-1 text-sm font-bold">{writer.name}</dd>
                                    </div>
                                ))}
                            </dl>
                        ) : null}
                    </section>

                    {cast.length > 0 ? (
                        <div id="cast" className="scroll-mt-24">
                            <MovieCastRail
                                cast={cast}
                                onSelectCastMember={member => navigate(`/person/${member.id}`)}
                                maxItems={8}
                            />
                        </div>
                    ) : null}

                    {movieReviews.length > 0 ? (
                        <div id="reviews" className="scroll-mt-24">
                            <MovieReviewsSection
                                reviews={movieReviews}
                                totalCount={movieReviews.length}
                                onReviewClick={review => openReviewPage(review)}
                            />
                        </div>
                    ) : null}

                    {hasMedia ? (
                        <div id="media" className="scroll-mt-24">
                            <MovieMediaSection
                                key={details.id}
                                videos={mediaVideos}
                                photos={mediaPhotos}
                                onSelectVideo={video => setPlayingVideo(video.key)}
                                onSelectPhoto={photo => setSelectedPhoto(photo)}
                            />
                        </div>
                    ) : null}

                    <section id="details" className="scroll-mt-24 border-y border-border">
                        <details className="group">
                            <summary className="pressable flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
                                <span>
                                    <span className="block text-lg font-extrabold tracking-[-0.02em]">Movie details</span>
                                    <span className="mt-0.5 block text-xs font-medium text-muted-foreground">Facts, keywords and official links</span>
                                </span>
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true">
                                    <ChevronDown className="h-4 w-4" />
                                </span>
                            </summary>
                            <div className="pb-6 pt-2">
                                <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4">
                                    {details.status ? <div><dt className="text-xs text-muted-foreground">Status</dt><dd className="mt-1 text-sm font-bold">{details.status}</dd></div> : null}
                                    {details.original_language ? <div><dt className="text-xs text-muted-foreground">Original language</dt><dd className="mt-1 text-sm font-bold uppercase">{details.original_language}</dd></div> : null}
                                    {formatMoney(details.budget) ? <div><dt className="text-xs text-muted-foreground">Budget</dt><dd className="mt-1 text-sm font-bold">{formatMoney(details.budget)}</dd></div> : null}
                                    {formatMoney(details.revenue) ? <div><dt className="text-xs text-muted-foreground">Revenue</dt><dd className="mt-1 text-sm font-bold">{formatMoney(details.revenue)}</dd></div> : null}
                                </dl>

                                {keywords.length > 0 ? (
                                    <div className="mt-6 border-t border-border pt-5">
                                        <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Keywords</h3>
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {keywords.slice(0, 12).map(keyword => (
                                                <span key={keyword.id} className="rounded-full border border-border bg-muted/55 px-2.5 py-1 text-xs font-semibold text-muted-foreground">{keyword.name}</span>
                                            ))}
                                        </div>
                                    </div>
                                ) : null}

                                {externalLinks.length > 0 ? (
                                    <div className="mt-6 flex flex-wrap gap-2 border-t border-border pt-5">
                                        {externalLinks.map(link => (
                                            <a
                                                key={link.label}
                                                href={link.href}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="pressable inline-flex min-h-10 items-center gap-2 rounded-full border border-border px-3 text-xs font-bold text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
                                            >
                                                <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                                                {link.label}
                                            </a>
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        </details>
                    </section>

                    {details.recommendations?.results?.length ? (
                        <section aria-labelledby="related-heading">
                            <div className="mb-3 flex items-center justify-between gap-4">
                                <h2 id="related-heading" className="text-lg font-extrabold tracking-[-0.02em] sm:text-xl">More like this</h2>
                                <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                            </div>
                            <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0">
                                {details.recommendations.results.slice(0, 12).map(recommendation => {
                                    const extendedRecommendation = recommendation as Movie & { name?: string };
                                    const recommendationTitle = extendedRecommendation.title || extendedRecommendation.name || 'Untitled';
                                    const routeType = recommendation.media_type === 'tv' ? 'tv' : recommendation.media_type === 'movie' ? 'movie' : isTv ? 'tv' : 'movie';
                                    const recommendationPoster = recommendation.poster_path
                                        ? `${TMDB_IMAGE_BASE}${recommendation.poster_path}`
                                        : recommendation.poster;
                                    return (
                                        <button
                                            key={`${routeType}-${recommendation.id}`}
                                            type="button"
                                            data-poster-pressable
                                            onClick={() => navigate(`/${routeType}/${recommendation.id}`)}
                                            className="pressable group w-[112px] shrink-0 snap-start rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:w-[132px]"
                                            aria-label={`View ${recommendationTitle}`}
                                        >
                                            <span className="poster-depth block aspect-[2/3] overflow-hidden rounded-xl border border-border bg-muted">
                                                {recommendationPoster ? (
                                                    <img src={recommendationPoster} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.025]" />
                                                ) : (
                                                    <span className="flex h-full w-full items-center justify-center text-muted-foreground"><Sparkles className="h-6 w-6" /></span>
                                                )}
                                            </span>
                                            <span className="mt-2 block truncate text-[13px] font-bold">{recommendationTitle}</span>
                                            {recommendation.year ? <span className="mt-0.5 block text-[11px] text-muted-foreground">{recommendation.year}</span> : null}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    ) : null}
                </div>
            </main>

            <MovieTrailerDialog
                open={Boolean(playingVideo)}
                videoKey={playingVideo}
                title={details.title}
                onOpenChange={open => {
                    if (!open) setPlayingVideo(null);
                }}
            />

            <Modal
                isOpen={Boolean(selectedPhoto)}
                onClose={() => setSelectedPhoto(null)}
                ariaLabel={selectedPhoto?.alt || `${details.title} photo`}
                className="w-full max-w-6xl"
                backdropClassName="bg-black/90"
            >
                <ModalContent className="max-h-[min(92dvh,var(--visual-viewport-height))] border-white/10 bg-black p-0" onClose={() => setSelectedPhoto(null)}>
                    {selectedPhoto ? (
                        <img src={selectedPhoto.imageUrl} alt={selectedPhoto.alt || `${details.title} photo`} className="max-h-[88dvh] w-full object-contain" />
                    ) : null}
                </ModalContent>
            </Modal>

            <PredictionVault
                isOpen={isPredictionVaultOpen}
                onClose={() => setIsPredictionVaultOpen(false)}
                movie={{ id: details.id, title: details.title, poster: details.poster, release_date: releaseDate, media_type: isTv ? 'tv' : 'movie' }}
                onSuccess={() => {
                    setShowPredictionToast(true);
                    window.setTimeout(() => setShowPredictionToast(false), 3000);
                }}
            />

            {interestBurst && routeVisible ? (
                <MovieInterestTicket key={interestBurst.id} burst={interestBurst} onComplete={clearInterestBurst} />
            ) : null}

            {feedbackMessage ? (
                <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-[var(--z-toast)] -translate-x-1/2 px-4" role="status" aria-live="polite">
                    <div className="whitespace-nowrap rounded-full border border-border bg-foreground px-4 py-2.5 text-sm font-bold text-background shadow-2xl">{feedbackMessage}</div>
                </div>
            ) : null}

            {showPredictionToast ? (
                <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-[var(--z-toast)] -translate-x-1/2 px-4" role="status">
                    <div className="flex items-center gap-2 whitespace-nowrap rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-2xl">
                        <Lock className="h-4 w-4" aria-hidden="true" />
                        Prediction locked
                    </div>
                </div>
            ) : null}
        </div>
    );
}
