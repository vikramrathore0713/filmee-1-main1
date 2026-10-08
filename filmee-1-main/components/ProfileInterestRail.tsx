import React from 'react';

import type { MovieInterest } from '../types';
import { formatCalendarDate } from '../utils/dateUtils';
import { ImageWithFallback } from './ImageWithFallback';

interface ProfileInterestRailProps {
    interests: MovieInterest[];
    onOpenMovie: (movieId: string) => void;
}

export function ProfileInterestRail({ interests, onOpenMovie }: ProfileInterestRailProps) {
    if (interests.length === 0) return null;

    return (
        <section className="mt-5" aria-labelledby="profile-interests-heading">
            <h2 id="profile-interests-heading" className="text-sm font-semibold tracking-[-0.015em] text-foreground [font-family:inherit]">
                Interested in
            </h2>

            <div className="no-scrollbar -mx-5 mt-3 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:-mx-7 sm:px-7" role="list" aria-label="Upcoming movies this user is interested in">
                {interests.map(interest => {
                    const movie = interest.movie;
                    const releaseDate = formatCalendarDate(movie.release_date, undefined, { month: 'short', day: 'numeric', year: 'numeric' });
                    return (
                        <button
                            key={interest.id}
                            type="button"
                            role="listitem"
                            onClick={() => onOpenMovie(String(movie.id))}
                            aria-label={`Open ${movie.title}${releaseDate ? `, releases ${releaseDate}` : ''}`}
                            data-poster-pressable
                            className="profile-interest-card pressable shrink-0 snap-start outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <ImageWithFallback
                                src={movie.poster}
                                fallbackIcon="film"
                                alt=""
                                sizes="40px"
                                className="profile-interest-poster"
                            />
                            <span className="min-w-0">
                                <span className="line-clamp-2 text-sm font-semibold leading-tight tracking-[-0.015em] text-foreground">{movie.title}</span>
                                <span className="mt-1.5 block text-[10px] font-medium text-muted-foreground">
                                    {releaseDate || 'Release date TBA'}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>
        </section>
    );
}

export default ProfileInterestRail;
