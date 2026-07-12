import React, { useState, useEffect } from 'react';
import { X, Calendar, Info } from 'lucide-react';
import { Dialog, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { UPCOMING_RELEASES, Release } from '../src/data/upcomingReleases';
import { fetchTMDB } from '../services/tmdbService';
import { TMDB_IMAGE_BASE } from '../mockDb';
import { useTheme } from './ThemeContext';

interface UpcomingReleasesDialogProps {
    isOpen: boolean;
    onClose: () => void;
}

interface EnrichedRelease extends Release {
    posterPath?: string;
    tmdbId?: number;
    mediaType?: 'movie' | 'tv';
}

export function UpcomingReleasesDialog({ isOpen, onClose }: UpcomingReleasesDialogProps) {
    const { theme } = useTheme();
    const navigate = useNavigate();
    const [releases, setReleases] = useState<EnrichedRelease[]>([]);
    const [loading, setLoading] = useState(true);

    // Cache to store enriched releases
    const releasesCache = React.useRef<Record<string, EnrichedRelease>>({});

    useEffect(() => {
        if (isOpen) {
            loadReleases();
        }
    }, [isOpen]);

    const loadReleases = async () => {
        const today = new Date();
        today.setHours(0, 0, 0, 0); // Normalize to midnight to include today's releases
        const futureLimit = new Date(today);
        futureLimit.setFullYear(today.getFullYear() + 2); // Extend to 2 years to cover Dec 2026

        // Filter releases: Today <= Release Date <= Today + 2 Years
        const filtered = UPCOMING_RELEASES.filter(r => {
            // Parse release date in local time to match 'today'
            const [year, month, day] = r.date.split('-').map(Number);
            const rDate = new Date(year, month - 1, day);
            return rDate >= today && rDate <= futureLimit;
        });

        // Sort by date
        filtered.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

        // Check if we have all needed data in cache
        const allCached = filtered.every(r => releasesCache.current[r.title]);

        if (allCached) {
            // Instant load from cache
            const cachedReleases = filtered.map(r => releasesCache.current[r.title]);
            setReleases(cachedReleases);
            setLoading(false);
            return;
        }

        setLoading(true);

        // Fetch posters for missing items
        const enriched = await Promise.all(filtered.map(async (release) => {
            // Return from cache if available
            if (releasesCache.current[release.title]) {
                return releasesCache.current[release.title];
            }

            try {
                // Search for the movie/show to get the poster
                const searchType = release.type.toLowerCase().includes('tv') ? 'tv' : 'movie';
                const query = release.title.split('(')[0].trim();

                const data = await fetchTMDB(`/search/${searchType}`, { query });

                let enrichedRelease: EnrichedRelease = { ...release, mediaType: searchType };

                if (data.results && data.results.length > 0) {
                    const match = data.results[0];
                    enrichedRelease = {
                        ...release,
                        posterPath: match.poster_path ? `${TMDB_IMAGE_BASE}${match.poster_path}` : undefined,
                        tmdbId: match.id,
                        mediaType: searchType
                    };
                }

                // Store in cache
                releasesCache.current[release.title] = enrichedRelease;
                return enrichedRelease;
            } catch (e) {
                console.error(`Failed to fetch info for ${release.title}`, e);
                // Even on error, cache the basic info so we don't retry immediately
                const basicRelease = { ...release };
                releasesCache.current[release.title] = basicRelease;
                return basicRelease;
            }
        }));

        setReleases(enriched);
        setLoading(false);
    };

    const formatDate = (dateStr: string) => {
        // Parse YYYY-MM-DD manually to avoid timezone issues with new Date(string)
        const [y, m, d] = dateStr.split('-').map(Number);
        const date = new Date(y, m - 1, d); // Local midnight

        const day = date.getDate();
        const month = date.toLocaleString('default', { month: 'short' });
        const year = date.getFullYear();

        const suffix = ["th", "st", "nd", "rd"];
        const v = day % 100;
        const ord = suffix[(v - 20) % 10] || suffix[v] || suffix[0];

        return `${day}${ord} ${month} ${year}`;
    };

    const handleReleaseClick = (release: EnrichedRelease) => {
        if (release.tmdbId && release.mediaType) {
            onClose(); // Close dialog first
            navigate(`/${release.mediaType}/${release.tmdbId}`);
        }
    };

    return (
        <Transition appear show={isOpen} as={Fragment}>
            <Dialog as="div" className="relative z-[100]" onClose={onClose}>
                <Transition.Child
                    as={Fragment}
                    enter="ease-out duration-300"
                    enterFrom="opacity-0"
                    enterTo="opacity-100"
                    leave="ease-in duration-200"
                    leaveFrom="opacity-100"
                    leaveTo="opacity-0"
                >
                    <div className="fixed inset-0 bg-black/90 backdrop-blur-sm" />
                </Transition.Child>

                <div className="fixed inset-0 z-[100] overflow-hidden">
                    <div className="flex h-full flex-col">
                        <Transition.Child
                            as={Fragment}
                            enter="ease-out duration-300"
                            enterFrom="opacity-0 translate-y-full"
                            enterTo="opacity-100 translate-y-0"
                            leave="ease-in duration-200"
                            leaveFrom="opacity-100 translate-y-0"
                            leaveTo="opacity-0 translate-y-full"
                        >
                            <Dialog.Panel className="w-full h-full bg-[#0f0f0f] shadow-xl flex flex-col">
                                <div className="flex justify-between items-center p-4 md:p-6 border-b border-white/10 bg-[#0f0f0f] z-10 shrink-0">
                                    <Dialog.Title as="h3" className="text-xl font-bold text-white flex items-center gap-2">
                                        <Calendar className="w-5 h-5 text-purple-500" />
                                        Release Calendar
                                    </Dialog.Title>
                                    <button
                                        onClick={onClose}
                                        className="p-2 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                                    >
                                        <X className="w-6 h-6" />
                                    </button>
                                </div>

                                {loading ? (
                                    <div className="flex-1 overflow-y-auto p-4 md:p-6 custom-scrollbar">
                                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 animate-pulse">
                                            {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
                                                <div key={i} className="aspect-[2/3] bg-white/5 rounded-xl" />
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex-1 overflow-y-auto p-4 md:p-6 custom-scrollbar pb-24">
                                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8">
                                            {releases.map((release, idx) => (
                                                <div key={idx} className="flex flex-col">
                                                    {/* Poster Container */}
                                                    <div
                                                        className={`relative aspect-[2/3] rounded-xl overflow-hidden bg-white/5 mb-3 shadow-lg group ${release.tmdbId ? 'cursor-pointer' : ''}`}
                                                        onClick={() => handleReleaseClick(release)}
                                                    >
                                                        {release.posterPath ? (
                                                            <img
                                                                src={release.posterPath}
                                                                alt={release.title}
                                                                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                                            />
                                                        ) : (
                                                            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-gray-500 bg-white/5">
                                                                <Info className="w-8 h-8 mb-2 opacity-50" />
                                                                <span className="text-xs">No Poster</span>
                                                            </div>
                                                        )}

                                                        {/* Date Badge on Poster */}
                                                        <div className="absolute top-2 right-2 px-2 py-1 rounded-md bg-black/60 backdrop-blur-md border border-white/10 text-xs font-bold text-white shadow-sm">
                                                            {formatDate(release.date)}
                                                        </div>
                                                    </div>

                                                    {/* Title and Info Below Poster */}
                                                    <div className="flex flex-col gap-1">
                                                        <h4
                                                            className={`text-white font-bold text-sm leading-tight line-clamp-2 ${release.tmdbId ? 'cursor-pointer hover:text-purple-400 transition-colors' : ''}`}
                                                            onClick={() => handleReleaseClick(release)}
                                                        >
                                                            {release.title}
                                                        </h4>
                                                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                                            <span className="text-gray-400 uppercase tracking-wider bg-white/5 px-1.5 py-0.5 rounded">
                                                                {release.type.split(' ')[0]} {/* e.g. "TV" or "Movie" */}
                                                            </span>
                                                            <span className="text-cyan-400 font-medium truncate max-w-full">
                                                                {release.platform}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </Dialog.Panel>
                        </Transition.Child>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
