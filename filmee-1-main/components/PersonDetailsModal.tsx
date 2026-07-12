import React, { useState, useEffect } from 'react';
import { X, Calendar, MapPin, Star, Film, Tv } from 'lucide-react';
import { Modal, ModalContent, Badge, Button } from './ui';
import { Person, Movie } from '../types';
import { TMDB_IMAGE_BASE, TMDB_BACKDROP_BASE } from '../mockDb';
import { fetchTMDB } from '../services/tmdbService';

interface PersonDetailsModalProps {
    isOpen: boolean;
    personId: string | null;
    onClose: () => void;
}

interface FullPersonDetails extends Person {
    combined_credits?: {
        cast: any[];
        crew: any[];
    };
    images?: {
        profiles: any[];
    };
}

export function PersonDetailsModal({
    isOpen, personId, onClose
}: PersonDetailsModalProps) {
    const [details, setDetails] = useState<FullPersonDetails | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (personId && isOpen) {
            setLoading(true);
            fetchTMDB(`/person/${personId}`, { append_to_response: "combined_credits,images" })
                .then(data => {
                    setDetails(data);
                })
                .catch(err => console.error("Failed to fetch person details", err))
                .finally(() => setLoading(false));
        } else {
            setDetails(null);
        }
    }, [personId, isOpen]);

    if (!personId && !isOpen) return null;
    if (!details && loading) return null; // Or show loading spinner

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
        <Modal isOpen={isOpen} onClose={onClose} className="max-w-4xl w-full p-0 overflow-hidden">
            {details && (
                <ModalContent className="max-w-4xl w-full p-0 overflow-hidden border border-slate-700 bg-[#1e293b] flex flex-col max-h-[90vh]">
                    <div className="flex-1 overflow-y-auto bg-[#1e293b]">
                        <div className="relative">
                            {/* Header Background - blurry version of profile or a known movie backdrop */}
                            <div className="h-48 bg-slate-900 overflow-hidden">
                                {knownFor[0]?.backdrop_path && (
                                    <img
                                        src={`${TMDB_BACKDROP_BASE}${knownFor[0].backdrop_path}`}
                                        className="w-full h-full object-cover opacity-30 blur-sm"
                                        alt="Backdrop"
                                    />
                                )}
                            </div>
                            <Button variant="ghost" size="icon" className="absolute top-4 right-4 text-white hover:bg-white/10 rounded-full z-10" onClick={onClose}>
                                <X className="w-6 h-6" />
                            </Button>

                            <div className="px-6 sm:px-10 -mt-24 flex flex-col md:flex-row gap-6 md:gap-8">
                                {/* Profile Image */}
                                <div className="shrink-0 relative z-10">
                                    <div className="w-40 h-60 sm:w-48 sm:h-72 rounded-xl overflow-hidden shadow-xl border-4 border-slate-800 bg-slate-800">
                                        {details.profile_path ? (
                                            <img
                                                src={`${TMDB_IMAGE_BASE}${details.profile_path}`}
                                                alt={details.name}
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center bg-slate-800 text-slate-500">
                                                <span className="text-4xl font-bold">{details.name.charAt(0)}</span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Basic Info */}
                                <div className="flex-1 pt-2 md:pt-28 pb-4">
                                    <h2 className="text-3xl sm:text-4xl font-bold text-slate-100 mb-2">{details.name}</h2>
                                    <div className="flex flex-wrap gap-4 text-sm text-slate-400">
                                        {details.birthday && (
                                            <div className="flex items-center gap-1.5">
                                                <Calendar className="w-4 h-4 text-slate-400" />
                                                <span>{details.birthday}</span>
                                            </div>
                                        )}
                                        {details.place_of_birth && (
                                            <div className="flex items-center gap-1.5">
                                                <MapPin className="w-4 h-4 text-slate-400" />
                                                <span>{details.place_of_birth}</span>
                                            </div>
                                        )}
                                        {details.known_for_department && (
                                            <Badge variant="secondary" className="bg-blue-900/20 text-blue-400 hover:bg-blue-900/40">
                                                {details.known_for_department}
                                            </Badge>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="p-6 sm:p-10 space-y-10">
                            {/* Biography */}
                            {details.biography && (
                                <section>
                                    <h3 className="text-xl font-bold text-slate-100 mb-3">Biography</h3>
                                    <p className="text-slate-300 leading-relaxed whitespace-pre-line">
                                        {details.biography || "No biography available."}
                                    </p>
                                </section>
                            )}

                            {/* Known For */}
                            {knownFor.length > 0 && (
                                <section>
                                    <h3 className="text-xl font-bold text-slate-100 mb-4 flex items-center gap-2">
                                        <Star className="w-5 h-5 text-yellow-500 fill-yellow-500" /> Known For
                                    </h3>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                                        {knownFor.map((item: any) => (
                                            <div key={item.id} className="group cursor-pointer">
                                                <div className="aspect-[2/3] rounded-lg overflow-hidden bg-slate-800 mb-2 shadow-sm group-hover:shadow-md transition-all">
                                                    {item.poster_path ? (
                                                        <img
                                                            src={`${TMDB_IMAGE_BASE}${item.poster_path}`}
                                                            alt={item.title || item.name}
                                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                        />
                                                    ) : (
                                                        <div className="w-full h-full flex items-center justify-center text-slate-300">
                                                            <Film className="w-8 h-8" />
                                                        </div>
                                                    )}
                                                </div>
                                                <h4 className="font-bold text-sm text-slate-100 line-clamp-1 group-hover:text-blue-400">
                                                    {item.title || item.name}
                                                </h4>
                                                <p className="text-xs text-slate-400">
                                                    {item.media_type === 'tv' ? 'TV Series' : 'Movie'}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </section>
                            )}

                            {/* Filmography */}
                            {filmography.length > 0 && (
                                <section>
                                    <h3 className="text-xl font-bold text-slate-100 mb-4">Filmography</h3>
                                    <div className="space-y-2">
                                        {filmography.slice(0, 20).map((item: any, index: number) => {
                                            const year = (item.release_date || item.first_air_date || "").split('-')[0];
                                            return (
                                                <div key={`${item.id}-${index}`} className="flex items-center gap-4 p-3 rounded-lg hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-700">
                                                    <span className="w-12 text-sm font-bold text-slate-500">{year || "—"}</span>
                                                    <div className="flex-1">
                                                        <p className="font-bold text-slate-100">{item.title || item.name}</p>
                                                        <div className="flex items-center gap-2 text-xs text-slate-400">
                                                            {item.media_type === 'tv' ? <Tv className="w-3 h-3" /> : <Film className="w-3 h-3" />}
                                                            <span>{item.character ? `as ${item.character}` : item.job}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {filmography.length > 20 && (
                                            <p className="text-center text-sm text-slate-500 pt-4">
                                                And {filmography.length - 20} more...
                                            </p>
                                        )}
                                    </div>
                                </section>
                            )}
                        </div>
                    </div>
                </ModalContent>
            )}
        </Modal>
    );
}
