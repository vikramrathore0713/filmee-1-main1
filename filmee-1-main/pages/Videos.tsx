import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Calendar, ExternalLink, Film, Play, RefreshCw } from "lucide-react";
import { motion } from "framer-motion";
import { GlassHeader } from "../components/GlassHeader";
import { Modal, ModalContent } from "../components/ui";
import { TMDB_IMAGE_BASE } from "../mockDb";
import { fetchTMDB } from "../services/tmdbService";
import { Trailer } from "../types";

interface TMDBMovie {
  id: number;
  title: string;
  poster_path?: string | null;
  overview?: string;
  release_date?: string;
  vote_average?: number;
}

interface TMDBVideo {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official?: boolean;
  published_at?: string;
}

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, mapper: (item: T) => Promise<R | null>): Promise<Array<R | null>> {
  const output: Array<R | null> = new Array(items.length).fill(null);
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      try {
        output[index] = await mapper(items[index]);
      } catch {
        output[index] = null;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return output;
}

function TrailerThumbnail({ videoKey, className }: { videoKey: string; className: string }) {
  const maxResolution = `https://i.ytimg.com/vi/${videoKey}/maxresdefault.jpg`;
  const standardResolution = `https://i.ytimg.com/vi/${videoKey}/mqdefault.jpg`;
  const [source, setSource] = useState(maxResolution);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSource(maxResolution);
    setFailed(false);
  }, [maxResolution]);

  if (failed) {
    return (
      <span className={`flex items-center justify-center bg-muted text-muted-foreground ${className}`} aria-hidden="true">
        <Film className="h-10 w-10" />
      </span>
    );
  }

  return (
    <img
      src={source}
      alt=""
      className={className}
      loading="lazy"
      onError={() => {
        if (source === maxResolution) setSource(standardResolution);
        else setFailed(true);
      }}
    />
  );
}

function TrailerPlayer({ trailer, onClose }: { trailer: Trailer | null; onClose: () => void }) {
  if (!trailer) return null;

  return (
    <Modal isOpen={Boolean(trailer)} onClose={onClose} fullScreen className="flex h-full max-w-5xl items-center" ariaLabel={`${trailer.title} trailer`}>
      <ModalContent onClose={onClose} className="h-[100dvh] w-full !max-h-none rounded-none border-0 bg-card p-0 text-foreground sm:h-auto sm:!max-h-[90vh] sm:rounded-2xl sm:border sm:border-border">
        <section aria-labelledby="trailer-player-title" className="min-h-0 overflow-y-auto">
          <div className="relative aspect-video w-full bg-black">
            <iframe
              key={trailer.key}
              src={`https://www.youtube.com/embed/${trailer.key}?autoplay=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`}
              title={`${trailer.title} — ${trailer.trailerTitle}`}
              className="h-full w-full"
              allowFullScreen
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
          <div className="p-5 sm:p-7">
            <div className="pr-8">
              <div className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-primary">Now playing</div>
              <h2 id="trailer-player-title" className="mt-2 text-2xl font-extrabold leading-tight sm:text-3xl">{trailer.title}</h2>
              <p className="mt-1.5 text-sm text-muted-foreground">{trailer.trailerTitle}</p>
            </div>
            <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Calendar className="h-4 w-4" /> {trailer.release_date || 'Release date TBA'}
            </div>
            {trailer.overview && <p className="mt-5 line-clamp-5 text-sm leading-6 text-foreground/80 sm:text-[15px]">{trailer.overview}</p>}
            <a
              href={trailer.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-muted/60 px-4 text-sm font-bold text-foreground transition-[transform,background-color] ease-out [transition-duration:120ms] hover:bg-muted active:scale-[0.98]"
              aria-label={`Watch ${trailer.title} trailer on YouTube`}
            >
              Watch on YouTube <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </section>
      </ModalContent>
    </Modal>
  );
}

export default function VideosPage() {
  const navigate = useNavigate();
  const [trailers, setTrailers] = useState<Trailer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTrailer, setSelectedTrailer] = useState<Trailer | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const requestVersion = useRef(0);

  const loadTrailers = useCallback(async () => {
    const requestId = ++requestVersion.current;
    setLoading(true);
    setError(null);

    try {
      const [popularData, upcomingData] = await Promise.all([
        fetchTMDB('/movie/popular', { language: 'en-US', page: '1' }),
        fetchTMDB('/movie/upcoming', { language: 'en-US', page: '1' }),
      ]);

      const popularMovies = (popularData.results || []).slice(0, 12) as TMDBMovie[];
      const upcomingMovies = (upcomingData.results || []).slice(0, 12) as TMDBMovie[];
      const uniqueMovies = Array.from(new Map([...popularMovies, ...upcomingMovies].map((movie) => [movie.id, movie])).values());

      const resolvedTrailers = await mapWithConcurrency(uniqueMovies, 4, async (movie): Promise<Trailer | null> => {
        const videosData = await fetchTMDB(`/movie/${movie.id}/videos`, { language: 'en-US' });
        const candidates = (videosData.results || [])
          .filter((video: TMDBVideo) => video.site === 'YouTube' && video.type === 'Trailer')
          .sort((a: TMDBVideo, b: TMDBVideo) => {
            if (a.official !== b.official) return a.official ? -1 : 1;
            return Date.parse(b.published_at || '') - Date.parse(a.published_at || '');
          }) as TMDBVideo[];
        const video = candidates[0];
        if (!video) return null;

        return {
          id: video.id,
          movieId: String(movie.id),
          title: movie.title,
          trailerTitle: video.name,
          key: video.key,
          poster: movie.poster_path ? `${TMDB_IMAGE_BASE}${movie.poster_path}` : '',
          overview: movie.overview || '',
          release_date: movie.release_date || '',
          vote_average: movie.vote_average || 0,
          youtubeUrl: `https://www.youtube.com/watch?v=${video.key}`,
          embedUrl: `https://www.youtube.com/embed/${video.key}`,
        };
      });

      if (requestId !== requestVersion.current) return;
      setTrailers(resolvedTrailers.filter((trailer): trailer is Trailer => trailer !== null));
    } catch (loadError) {
      console.error('Failed to load trailers', loadError);
      if (requestId === requestVersion.current) {
        setTrailers([]);
        setError('Trailers could not be loaded right now. Please try again.');
      }
    } finally {
      if (requestId === requestVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTrailers();
    return () => {
      requestVersion.current += 1;
    };
  }, [loadTrailers]);

  const performSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (searchQuery.trim()) navigate(`/search?q=${encodeURIComponent(searchQuery)}`);
  };

  return (
    <div className="min-h-[100dvh] bg-background pb-32 text-foreground">
      <GlassHeader
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        performSearch={performSearch}
        searchResults={searchResults}
        setSearchResults={setSearchResults}
      />

      <main className="mx-auto max-w-6xl px-5 pb-10 pt-8 sm:px-8 sm:pt-10">
        <header className="mb-7 flex flex-col gap-3 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Trailers</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">Watch trailers for popular and upcoming films.</p>
          </div>
          {!loading && trailers.length > 0 && (
            <span className="w-fit shrink-0 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-xs font-semibold text-muted-foreground">{trailers.length} trailers</span>
          )}
        </header>

        <section aria-labelledby="trailer-wall-title" aria-busy={loading}>
          <h2 id="trailer-wall-title" className="sr-only">Popular and upcoming trailers</h2>

          {error && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-4 text-sm" role="alert">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">{error}</p>
                <button type="button" onClick={loadTrailers} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-xs font-extrabold text-primary-foreground transition-transform active:scale-[0.98]">
                  <RefreshCw className="h-4 w-4" /> Retry
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {loading ? (
              Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="overflow-hidden rounded-xl border border-border bg-card">
                  <div className="aspect-video animate-pulse bg-muted" />
                  <div className="space-y-2 p-4"><div className="h-4 w-4/5 animate-pulse rounded-full bg-muted" /><div className="h-3 w-2/5 animate-pulse rounded-full bg-muted" /></div>
                </div>
              ))
            ) : (
              trailers.map((trailer, index) => (
                <motion.button
                  type="button"
                  key={`${trailer.movieId}-${trailer.id}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(index, 8) * 0.035 }}
                  onClick={() => setSelectedTrailer(trailer)}
                  aria-label={`Play trailer for ${trailer.title}`}
                  className="group flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-[transform,border-color,background-color] ease-out [transition-duration:120ms] hover:border-cinema-cyan/25 hover:bg-muted/20 active:scale-[0.985]"
                >
                  <span className="relative block aspect-video w-full overflow-hidden bg-muted">
                    <TrailerThumbnail videoKey={trailer.key} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.025]" />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" aria-hidden="true" />
                    <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-slate-950/80 text-white shadow-xl backdrop-blur-sm sm:h-14 sm:w-14">
                        <Play className="ml-0.5 h-5 w-5 fill-current sm:h-6 sm:w-6" />
                      </span>
                    </span>
                  </span>
                  <span className="flex min-h-24 w-full flex-col p-4">
                    <span className="line-clamp-2 text-base font-extrabold leading-5">{trailer.title}</span>
                    <span className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <Calendar className="h-3.5 w-3.5" /> {trailer.release_date || 'Release date TBA'}
                    </span>
                  </span>
                </motion.button>
              ))
            )}
          </div>

          {!loading && !error && trailers.length === 0 && (
            <div className="mt-2 flex min-h-72 items-center justify-center rounded-xl border border-border bg-card p-8 text-center">
              <div>
                <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"><Film className="h-7 w-7" /></span>
                <h2 className="text-xl font-bold">No trailers available</h2>
                <p className="mt-2 text-sm text-muted-foreground">Check back soon or try loading the trailer wall again.</p>
                <button type="button" onClick={loadTrailers} className="mt-5 min-h-11 rounded-lg border border-border bg-muted px-4 text-sm font-bold hover:bg-muted/80">Try again</button>
              </div>
            </div>
          )}
        </section>
      </main>

      <TrailerPlayer trailer={selectedTrailer} onClose={() => setSelectedTrailer(null)} />
    </div>
  );
}
