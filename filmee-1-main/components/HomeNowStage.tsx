import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Clapperboard, Projector, RefreshCw, Star } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { CarouselMovie } from './LiquidCarousel';
import { FilmPoster } from './FilmPoster';
import { ImageWithFallback } from './ImageWithFallback';

interface HomeNowStageProps {
    movies: CarouselMovie[];
    isLoading?: boolean;
    error?: boolean;
    onRetry?: () => void;
    onExperienceClick?: () => void;
}

const movieScore = (rating?: number) => {
    if (!rating || rating <= 0) return null;
    return Math.round(rating <= 10 ? rating * 10 : rating);
};

export function HomeNowStage({ movies, isLoading, error, onRetry, onExperienceClick }: HomeNowStageProps) {
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();
    const spotlight = movies[0];
    const ranked = movies.slice(1, 6);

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

    const score = movieScore(spotlight.rating);

    return (
        <section className="home-now-stage" aria-labelledby="filmee-now-heading">
            <div className="home-now-heading">
                <div>
                    <p className="home-now-kicker">FILMEE NOW</p>
                    <h2 id="filmee-now-heading">What the community is watching</h2>
                </div>
                <button type="button" className="home-now-experience" onClick={onExperienceClick}>
                    <Projector className="h-4 w-4" aria-hidden="true" />
                    <span>Experience</span>
                </button>
            </div>

            <div className="home-now-track" role="list" aria-label="Ranked films happening now">
                <motion.button
                    type="button"
                    role="listitem"
                    className="home-now-spotlight group"
                    onClick={() => openMovie(spotlight)}
                    whileTap={reduceMotion ? undefined : { scale: 0.988 }}
                    aria-label={`Open ${spotlight.title}, ranked number 1`}
                >
                    <ImageWithFallback
                        src={spotlight.backdrop || spotlight.poster}
                        alt=""
                        fallbackIcon="film"
                        loading="eager"
                        sizes="(max-width: 767px) 90vw, 640px"
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.025] motion-reduce:transition-none"
                    />
                    <span className="home-now-spotlight-scrim" aria-hidden="true" />
                    <span className="home-now-rank" aria-hidden="true">01</span>
                    <FilmPoster
                        src={spotlight.poster}
                        title={spotlight.title}
                        eager
                        decorative
                        className="home-now-spotlight-poster"
                        sizes="92px"
                    />
                    <span className="home-now-spotlight-copy">
                        <span className="home-now-meta-row">
                            <span>Trending now</span>
                            {score && <span className="home-now-score"><Star className="h-3 w-3 fill-current" aria-hidden="true" />{score}</span>}
                        </span>
                        <span className="home-now-title">{spotlight.title}</span>
                        <span className="home-now-supporting">
                            {spotlight.year || 'New'}
                            {spotlight.filmeeReviewCount ? ` · ${spotlight.filmeeReviewCount} FILMEE ${spotlight.filmeeReviewCount === 1 ? 'review' : 'reviews'}` : ' · People are talking'}
                        </span>
                    </span>
                    <span className="home-now-open" aria-hidden="true"><ArrowUpRight className="h-4 w-4" /></span>
                </motion.button>

                {ranked.map((movie, index) => {
                    const rank = index + 2;
                    const rankedScore = movieScore(movie.rating);
                    return (
                        <motion.button
                            key={movie.id}
                            type="button"
                            role="listitem"
                            className="home-now-ranked group"
                            onClick={() => openMovie(movie)}
                            whileTap={reduceMotion ? undefined : { scale: 0.975 }}
                            aria-label={`Open ${movie.title}, ranked number ${rank}`}
                        >
                            <FilmPoster
                                src={movie.poster}
                                title={movie.title}
                                decorative
                                className="home-now-ranked-poster"
                                imageClassName="transition-transform duration-500 group-hover:scale-[1.035] motion-reduce:transition-none"
                                sizes="132px"
                            />
                            <span className="home-now-ranked-number" aria-hidden="true">{String(rank).padStart(2, '0')}</span>
                            <span className="home-now-ranked-title">{movie.title}</span>
                            <span className="home-now-ranked-meta">
                                {movie.year || 'New'}
                                {rankedScore ? <><span aria-hidden="true">·</span><span>{rankedScore}</span></> : null}
                            </span>
                        </motion.button>
                    );
                })}
            </div>
        </section>
    );
}
