import React from 'react';
import { Sparkles } from 'lucide-react';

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
        <section className="mt-6 border-t border-border/70 pt-5" aria-labelledby="profile-interests-heading">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.16em] text-primary">Release radar</p>
                    <h2 id="profile-interests-heading" className="mt-1 text-base font-extrabold tracking-[-0.025em] text-foreground [font-family:inherit]">
                        Interested in
                    </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/[0.07] px-2.5 py-1 text-[10px] font-extrabold text-primary">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {interests.length}
                </span>
            </div>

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
                            className="pressable group relative h-[7.2rem] w-[15rem] shrink-0 snap-start overflow-hidden rounded-2xl border border-border/80 bg-card text-left shadow-sm outline-none transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transform-none sm:w-[17rem]"
                        >
                            <ImageWithFallback
                                src={movie.backdrop || movie.poster}
                                fallbackSrc={movie.poster}
                                alt=""
                                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.025] motion-reduce:transition-none"
                            />
                            <span className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/15" aria-hidden="true" />
                            <span className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/70 to-transparent" aria-hidden="true" />
                            <span className="absolute inset-y-0 left-0 flex w-[78%] flex-col justify-end p-3.5 text-white">
                                <span className="line-clamp-2 text-sm font-extrabold leading-tight tracking-[-0.02em]">{movie.title}</span>
                                <span className="mt-1.5 flex items-center gap-1.5 text-[10px] font-bold text-white/65">
                                    <Sparkles className="h-3 w-3 text-[#cbb7f0]" aria-hidden="true" />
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
