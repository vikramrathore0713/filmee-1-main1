import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Clapperboard, Projector, RefreshCw, Star } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { CarouselMovie } from './LiquidCarousel';
import { FilmPoster } from './FilmPoster';
import { ImageWithFallback } from './ImageWithFallback';
import '../src/styles/home-now-trending-refinement.css';

interface HomeNowStageProps {
    movies: CarouselMovie[];
    isLoading?: boolean;
    error?: boolean;
    onRetry?: () => void;
    onExperienceClick?: () => void;
}

const movieScore = (rating?: number) => {
    if (!rating || !Number.isFinite(rating) || rating <= 0) return null;
    return Math.min(100, Math.round(rating <= 10 ? rating * 10 : rating));
};

const releaseFormatter = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const releaseLabel = (movie: CarouselMovie) => movie.releaseDate
    ? releaseFormatter.format(new Date(`${movie.releaseDate}T00:00:00Z`))
    : null;
const movieLabel = (movie: CarouselMovie, rank: number) =>
    `Open ${movie.title}, ranked number ${rank}${movie.isUpcoming ? `, upcoming, releases ${releaseLabel(movie)}` : ''}`;

function HomeNowCard({ movie, rank, onOpen, reduceMotion }: {
    movie: CarouselMovie;
    rank: number;
    onOpen: (movie: CarouselMovie) => void;
    reduceMotion: boolean | null;
}) {
    const score = movie.isUpcoming ? null : movieScore(movie.rating);
    return (
        <motion.button
            type="button"
            role="listitem"
            className="home-now-card group"
            onClick={() => onOpen(movie)}
            data-detail-path={`/${movie.media_type === 'tv' ? 'tv' : 'movie'}/${movie.id}`}
            whileTap={reduceMotion ? undefined : { scale: 0.988 }}
            aria-label={movieLabel(movie, rank)}
        >
            <ImageWithFallback
                src={movie.backdrop || movie.poster}
                alt=""
                fallbackIcon="film"
                loading={rank === 1 ? 'eager' : 'lazy'}
                sizes="(max-width: 1023px) 79vw, 340px"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.025] motion-reduce:transition-none"
            />
            <span className="home-now-card-scrim" aria-hidden="true" />
            <span className="home-now-card-rank" aria-hidden="true">#{String(rank).padStart(2, '0')}</span>
            <FilmPoster
                src={movie.poster}
                title={movie.title}
                eager={rank === 1}
                decorative
                className="home-now-card-poster"
                sizes="72px"
            />
            <span className="home-now-card-copy">
                <span className="home-now-card-meta-row">
                    <span>{movie.isUpcoming ? 'Upcoming' : 'Trending now'}</span>
                    {score !== null && <span className="home-now-card-score"><Star aria-hidden="true" /><span>{score}%</span><span>community</span></span>}
                </span>
                <span className="home-now-card-title">{movie.title}</span>
                <span className="home-now-card-supporting">
                    {movie.isUpcoming ? <>
                        Releases <time dateTime={movie.releaseDate}>{releaseLabel(movie)}</time>
                    </> : <>
                        {movie.year || 'New'}
                        {movie.filmeeReviewCount ? ` · ${movie.filmeeReviewCount} FILMEE ${movie.filmeeReviewCount === 1 ? 'review' : 'reviews'}` : ' · People are talking'}
                    </>}
                </span>
            </span>
            <span className="home-now-card-open" aria-hidden="true"><ArrowUpRight /></span>
        </motion.button>
    );
}

export function HomeNowStage({ movies, isLoading, error, onRetry, onExperienceClick }: HomeNowStageProps) {
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();
    const spotlight = movies[0];

    const openMovie = (movie: CarouselMovie) => {
        navigate(`/${movie.media_type === 'tv' ? 'tv' : 'movie'}/${movie.id}`);
    };

    if (isLoading) {
        return (
            <section className="home-now-stage" aria-label="Loading films happening now" role="status">
                <div className="home-now-heading">
                    <div className="h-3 w-24 animate-pulse bg-white/10" />
                    <div className="h-3 w-16 animate-pulse bg-white/10" />
                </div>
                <div className="home-now-loading animate-pulse">
                    <div className="absolute inset-0 bg-white/[0.035]" />
                    <div className="absolute bottom-5 left-5 h-28 w-[4.7rem] bg-white/10" />
                    <div className="absolute bottom-8 left-28 right-6 space-y-3">
                        <div className="h-3 w-20 bg-white/10" />
                        <div className="h-7 w-4/5 bg-white/10" />
                        <div className="h-3 w-32 bg-white/10" />
                    </div>
                </div>
            </section>
        );
    }

    if (error || !spotlight) {
        return (
            <section className="home-now-stage" aria-label="Films happening now">
                <div className="home-now-heading">
                    <div>
                        <p className="home-now-kicker">FILMEE NOW</p>
                        <h2>At the movies</h2>
                    </div>
                </div>
                <div className="home-now-unavailable">
                    <Clapperboard className="h-6 w-6" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                        <p className="font-bold text-[#f4efe7]">The marquee is updating.</p>
                        <p className="mt-1 text-sm text-[#aaa3ae]">Your conversations are still available below.</p>
                    </div>
                    {onRetry && (
                        <button type="button" onClick={onRetry} className="home-now-retry">
                            <RefreshCw className="h-4 w-4" aria-hidden="true" />
                            Retry
                        </button>
                    )}
                </div>
            </section>
        );
    }

    return (
        <section className="home-now-stage" aria-labelledby="filmee-now-heading">
            <div className="home-now-heading">
                <div>
                    <p className="home-now-kicker">FILMEE NOW</p>
                    <h2 id="filmee-now-heading">What the community is watching</h2>
                </div>
                <button
                    type="button"
                    className="home-now-experience"
                    onClick={onExperienceClick}
                    aria-label="Open this week’s theatrical Experience guide"
                >
                    <span className="home-now-experience-mark" aria-hidden="true">
                        <Projector />
                    </span>
                    <span className="home-now-experience-copy">
                        <span>Experience</span>
                        <small>This week</small>
                    </span>
                </button>
            </div>

            <div className="home-now-track" role="list" aria-label="Ranked films happening now">
                {movies.slice(0, 6).map((movie, index) => (
                    <HomeNowCard
                        key={movie.id}
                        movie={movie}
                        rank={index + 1}
                        onOpen={openMovie}
                        reduceMotion={reduceMotion}
                    />
                ))}
            </div>
        </section>
    );
}
