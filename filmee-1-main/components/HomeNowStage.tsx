import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Clapperboard, Flame, RefreshCw, Star } from 'lucide-react';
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
    const cover = movie.backdrop || movie.poster;
    return (
        <motion.button
            type="button"
            role="listitem"
            className="home-now-card group"
            onClick={() => onOpen(movie)}
            data-has-cover={Boolean(cover)}
            data-detail-path={`/${movie.media_type === 'tv' ? 'tv' : 'movie'}/${movie.id}`}
            whileTap={reduceMotion ? undefined : { scale: 0.988 }}
            aria-label={movieLabel(movie, rank)}
        >
            {cover && <span className="home-now-card-cover" aria-hidden="true">
                <ImageWithFallback
                    src={cover}
                    fallbackSrc={movie.backdrop ? movie.poster : undefined}
                    alt=""
                    fallbackIcon="film"
                    className="home-now-card-cover-image"
                    loading={rank === 1 ? 'eager' : 'lazy'}
                    sizes="(min-width: 1024px) 346px, (min-width: 469px) 384px, (max-width: 321px) 264px, 82vw"
                />
                <span className="home-now-card-cover-scrim" />
            </span>}
            <span className="home-now-card-rank" aria-hidden="true">{rank}</span>
            <FilmPoster
                src={movie.poster}
                title={movie.title}
                eager={rank === 1}
                decorative
                className="home-now-card-poster"
                sizes="(max-width: 639px) 56px, 64px"
            />
            <span className="home-now-card-copy">
                <span className="home-now-card-title">{movie.title}</span>
                <span className="home-now-card-supporting">
                    {movie.isUpcoming ? <>
                        Releases <time dateTime={movie.releaseDate}>{releaseLabel(movie)}</time>
                    </> : <>
                        {movie.year || 'New'}
                        {movie.filmeeReviewCount ? ` · ${movie.filmeeReviewCount} FILMEE ${movie.filmeeReviewCount === 1 ? 'review' : 'reviews'}` : ' · People are talking'}
                    </>}
                </span>
                <span className="home-now-card-meta-row">
                    {movie.isUpcoming && movie.interestCount ? <span className="home-now-card-interest">
                        <Flame aria-hidden="true" />
                        {movie.interestCount.toLocaleString()} Interested
                    </span> : <>
                        {score !== null ? <span className="home-now-card-score"><Star aria-hidden="true" /><span>{score}%</span><span>community</span></span> : <span>{movie.isUpcoming ? 'Upcoming' : 'Trending now'}</span>}
                    </>}
                </span>
            </span>
        </motion.button>
    );
}

export function HomeNowStage({ movies, isLoading, error, onRetry }: HomeNowStageProps) {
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
                    <h2 className="home-now-kicker">FILMEE NOW</h2>
                </div>
                <span className="sr-only">Loading ranked films</span>
                <div className="home-now-track" aria-hidden="true">
                    {[1, 2].map(rank => <div key={rank} className="home-now-loading animate-pulse motion-reduce:animate-none">
                        <span className="home-now-skeleton-rank" />
                        <span className="home-now-skeleton-poster" />
                        <span className="home-now-skeleton-copy"><span /><span /><span /></span>
                    </div>)}
                </div>
            </section>
        );
    }

    if (error || !spotlight) {
        return (
            <section className="home-now-stage" aria-label="Films happening now">
                <div className="home-now-heading">
                    <h2 className="home-now-kicker">FILMEE NOW</h2>
                </div>
                <div className="home-now-unavailable">
                    <Clapperboard className="h-6 w-6" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                        <p className="font-bold text-[color:var(--cinema-ink,#f4efe7)]">The marquee is updating.</p>
                        <p className="mt-1 text-sm text-[color:var(--cinema-secondary,#aaa3ae)]">Your conversations are still available below.</p>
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
                <h2 id="filmee-now-heading" className="home-now-kicker">FILMEE NOW</h2>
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
