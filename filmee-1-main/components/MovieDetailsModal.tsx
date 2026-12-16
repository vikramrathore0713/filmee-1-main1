import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Star, X, Clock, Calendar, Users, Film, PlayCircle, Check, Plus, Image as ImageIcon, Loader2, Tv } from 'lucide-react';
import { Modal, ModalContent, Badge, Button } from './ui';
import { Movie } from '../types';
import { TMDB_IMAGE_BASE, mockDb } from '../mockDb';
import { useMovieLibraryStatus } from '../utils/useMovieLibraryStatus';
import { prepareTitleMedia, TITLE_MEDIA_PARAMS } from '../utils/movieMedia';
import { fetchTMDB } from '../services/tmdbService';

interface MovieDetailsModalProps {
  isOpen: boolean;
  movie: Movie | null;
  onClose: () => void;
}

interface FullMovieDetails extends Omit<Movie, 'genres'> {
  genres?: { id: number; name: string }[];
  runtime?: number;
  credits?: {
    cast: { id: number; name: string; character: string; profile_path: string | null }[];
    crew: { id: number; name: string; job: string; profile_path: string | null }[];
  };
  videos?: {
    results: { key: string; name: string; type: string; site: string }[];
  };
  // TV Specific
  number_of_seasons?: number;
  number_of_episodes?: number;
  created_by?: { id: number; name: string }[];
  first_air_date?: string;
  name?: string;
}

export function MovieDetailsModal({
  isOpen, movie, onClose
}: MovieDetailsModalProps) {
  const [details, setDetails] = useState<FullMovieDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const { status: movieStatus, message: libraryMessage, toggle: toggleLibrary } = useMovieLibraryStatus(movie?.id, mockDb.currentUser?.id, isOpen);

  useEffect(() => {
    let active = true;
    setDetails(null);
    if (movie?.id && isOpen) {
      setLoading(true);
      const isTv = movie.media_type === 'tv';
      const endpoint = isTv ? `/tv/${movie.id}` : `/movie/${movie.id}`;

      fetchTMDB(endpoint, TITLE_MEDIA_PARAMS)
        .then(raw => {
          if (!active) return;
          const data = prepareTitleMedia(raw, isTv);
          setDetails({
            ...movie,
            ...data,
            title: isTv ? (data.name || movie.title) : (data.title || movie.title),
            year: isTv
              ? (data.first_air_date ? parseInt(data.first_air_date.split('-')[0], 10) : movie.year)
              : (data.release_date ? parseInt(data.release_date.split('-')[0], 10) : movie.year),
            poster: data.poster_path ? `${TMDB_IMAGE_BASE}${data.poster_path}` : movie.poster,
            backdrop: data.backdrop_path ? `${TMDB_IMAGE_BASE}${data.backdrop_path}` : movie.backdrop,
            runtime: isTv ? (data.episode_run_time?.[0] || 0) : data.runtime,
            genres: data.genres,
            credits: data.credits,
            videos: data.videos,
            // TV fields
            number_of_seasons: data.number_of_seasons,
            number_of_episodes: data.number_of_episodes,
            created_by: data.created_by
          });
        })
        .catch(err => { if (active) console.error("Failed to fetch details", err); })
        .finally(() => { if (active) setLoading(false); });
    } else {
      setDetails(null);
    }
    return () => { active = false; };
  }, [movie, isOpen]);

  const handleToggleStatus = async (status: 'watched' | 'watchlist') => {
    const targetMovie = details || movie;
    if (!targetMovie) return;

    const libraryMovie: Movie = {
      ...targetMovie,
      genres: details?.genres?.map((genre) => genre.name) ?? movie?.genres,
    };
    await toggleLibrary(libraryMovie, status);
  };

  if (!movie && !isOpen) return null;

  const currentMovie = details || movie;

  // Handle Director / Creator
  const director = details?.credits?.crew?.find(c => c.job === 'Director')?.name;
  const creators = details?.created_by?.map(c => c.name).join(", ");
  const showCreator = movie?.media_type === 'tv' ? creators : director;
  const creatorLabel = movie?.media_type === 'tv' ? "Created By" : "Director";

  const cast = details?.credits?.cast?.slice(0, 6);
  const trailer = details?.videos?.results?.find(v => v.type === 'Trailer' && v.site === 'YouTube');

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-4xl w-full p-0 overflow-hidden">
      {currentMovie && (
        <ModalContent className="max-w-4xl w-full p-0 overflow-hidden border border-slate-700 bg-[#1e293b] flex flex-col max-h-[90vh]">
          <div className="relative h-64 sm:h-96 shrink-0">
            <img src={currentMovie.backdrop || currentMovie.poster} alt={currentMovie.title} className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent" />
            <div className="absolute bottom-0 left-0 p-8 text-white w-full">
              <h2 className="text-3xl sm:text-4xl font-bold drop-shadow-md">{currentMovie.title}</h2>
              <div className="flex flex-wrap items-center gap-4 mt-2 text-sm sm:text-base font-medium text-white/90">
                {currentMovie.year && (
                  <span className="flex items-center gap-1.5 bg-white/20 px-2 py-0.5 rounded backdrop-blur-md">
                    <Calendar className="w-4 h-4" /> {currentMovie.year}
                  </span>
                )}
                {details?.runtime ? (
                  <span className="flex items-center gap-1.5 bg-white/20 px-2 py-0.5 rounded backdrop-blur-md">
                    <Clock className="w-4 h-4" /> {Math.floor(details.runtime / 60)}h {details.runtime % 60}m
                  </span>
                ) : null}
                {details?.number_of_seasons ? (
                  <span className="flex items-center gap-1.5 bg-white/20 px-2 py-0.5 rounded backdrop-blur-md">
                    <Tv className="w-4 h-4" /> {details.number_of_seasons} Seasons
                  </span>
                ) : null}

                {currentMovie.rating && (
                  <span className="flex items-center gap-1.5 bg-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded backdrop-blur-md border border-yellow-500/30">
                    <Star className="w-4 h-4 fill-current" />
                    <span>{currentMovie.rating?.toFixed(1)}</span>
                  </span>
                )}
              </div>
            </div>
            <Button variant="ghost" size="icon" className="absolute top-4 right-4 text-white hover:bg-white/10 rounded-full" onClick={onClose}>
              <X className="w-6 h-6" />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-8 bg-[#1e293b]">
            <div className="grid grid-cols-1 md:grid-cols-[2fr_1fr] gap-8">
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-bold text-slate-100 mb-2 flex items-center gap-2">
                    <Film className="w-5 h-5 text-blue-400" /> Synopsis
                  </h3>
                  <p className="text-slate-300 leading-relaxed text-base sm:text-lg">
                    {currentMovie.synopsis || "No synopsis available."}
                  </p>
                </div>

                {details?.genres && (
                  <div className="flex flex-wrap gap-2">
                    {details.genres.map(g => (
                      <Badge key={g.id} variant="secondary" className="px-3 py-1 text-sm bg-slate-800 hover:bg-slate-700 text-slate-200">
                        {g.name}
                      </Badge>
                    ))}
                  </div>
                )}

                {cast && cast.length > 0 && (
                  <div>
                    <h3 className="text-lg font-bold text-slate-100 mb-4 flex items-center gap-2">
                      <Users className="w-5 h-5 text-blue-400" /> Top Cast
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                      {cast.map(person => (
                        <div key={person.id} className="flex items-center gap-3 bg-slate-800/50 p-2 rounded-lg border border-slate-700">
                          {person.profile_path ? (
                            <img src={`${TMDB_IMAGE_BASE}${person.profile_path}`} alt={person.name} className="w-10 h-10 rounded-full object-cover" />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center text-slate-400 font-bold text-xs">
                              {person.name.charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-100 truncate">{person.name}</p>
                            <p className="text-xs text-slate-400 truncate">{person.character}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-6">
                {showCreator && (
                  <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700">
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">{creatorLabel}</span>
                    <span className="text-base font-semibold text-slate-100">{showCreator}</span>
                  </div>
                )}

                {trailer && (
                  <a
                    href={`https://www.youtube.com/watch?v=${trailer.key}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block w-full"
                  >
                    <div className="relative aspect-video rounded-xl overflow-hidden group cursor-pointer shadow-md">
                      <img src={`https://img.youtube.com/vi/${trailer.key}/hqdefault.jpg`} alt="Trailer" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/40 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                        <PlayCircle className="w-12 h-12 text-white opacity-90 group-hover:scale-110 transition-transform" />
                      </div>
                      <div className="absolute bottom-2 left-2 bg-black/60 text-white text-xs px-2 py-1 rounded">
                        Watch Trailer
                      </div>
                    </div>
                  </a>
                )}

                <div className="space-y-2">
                  {libraryMessage && <p role="status" className="text-sm text-slate-300">{libraryMessage}</p>}
                  <Button
                    className={`w-full font-semibold transition-colors ${movieStatus === 'watchlist' ? 'bg-slate-800 hover:bg-slate-900 text-white' : 'bg-blue-600 hover:bg-blue-700 text-white'}`}
                    onClick={() => handleToggleStatus('watchlist')}
                  >
                    {movieStatus === 'watchlist' ? (
                      <>
                        <Check className="w-4 h-4 mr-2" />
                        In Watchlist
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4 mr-2" />
                        Add to Watchlist
                      </>
                    )}
                  </Button>
                  <Button
                    variant={movieStatus === 'watched' ? 'default' : 'outline'}
                    className={`w-full border-slate-700 transition-colors ${movieStatus === 'watched' ? 'bg-green-600 hover:bg-green-700 text-white border-transparent' : 'text-slate-300 hover:bg-slate-800'}`}
                    onClick={() => handleToggleStatus('watched')}
                  >
                    {movieStatus === 'watched' ? (
                      <>
                        <Check className="w-4 h-4 mr-2" />
                        Watched
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4 mr-2" />
                        Mark as Watched
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </ModalContent>
      )}
    </Modal>
  );
}
