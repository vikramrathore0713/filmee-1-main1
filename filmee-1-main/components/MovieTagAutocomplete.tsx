import React, { useState, useEffect, useCallback } from 'react';
import { Loader2 } from 'lucide-react';
import { fetchTMDB } from '../services/tmdbService';
import { MovieTag } from '../types';
import { TMDB_IMAGE_BASE } from '../mockDb';

const TMDB_THUMB_BASE = "https://image.tmdb.org/t/p/w92";

interface MovieTagAutocompleteProps {
    query: string;
    onSelect: (movie: MovieTag) => void;
    onClose: () => void;
}

interface SearchResult {
    id: number;
    title?: string;
    name?: string;
    poster_path?: string;
    media_type: 'movie' | 'tv' | 'person';
    release_date?: string;
    first_air_date?: string;
}

/**
 * Normalize movie title to a tag name (lowercase, no spaces/special chars)
 */
export function normalizeMovieTag(title: string): string {
    return title
        .toLowerCase()
        .replace(/[^a-z0-9]/g, ''); // Remove all non-alphanumeric characters
}

export function MovieTagAutocomplete({ query, onSelect, onClose }: MovieTagAutocompleteProps) {
    const [results, setResults] = useState<SearchResult[]>([]);
    const [loading, setLoading] = useState(false);

    // Debounced search
    useEffect(() => {
        if (!query || query.length < 2) {
            setResults([]);
            return;
        }

        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                // Query now includes spaces (user types "#spider man brand new day")
                const data = await fetchTMDB("/search/multi", { query });
                const filtered = (data.results || [])
                    .filter((r: SearchResult) => r.media_type === 'movie' || r.media_type === 'tv')
                    .slice(0, 10); // Max 10 results
                setResults(filtered);
            } catch (error) {
                console.error("Movie search failed:", error);
                setResults([]);
            } finally {
                setLoading(false);
            }
        }, 300);

        return () => clearTimeout(timer);
    }, [query]);

    const handleSelect = (result: SearchResult) => {
        const title = result.title || result.name || '';
        const year = (result.release_date || result.first_air_date)?.split('-')[0] || '';
        const movieTag: MovieTag = {
            id: String(result.id),
            title: title,
            tagName: normalizeMovieTag(title),
            media_type: result.media_type as 'movie' | 'tv',
            poster: result.poster_path ? `${TMDB_IMAGE_BASE}${result.poster_path}` : undefined,
            year: year
        };
        onSelect(movieTag);
    };

    if (!query || query.length < 2) return null;

    return (
        <div className="absolute z-50 w-full max-w-sm bg-card border border-border rounded-xl shadow-xl overflow-hidden mt-1">
            {loading ? (
                <div className="flex items-center justify-center p-4">
                    <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
            ) : results.length === 0 ? (
                <div className="p-3 text-sm text-muted-foreground text-center">
                    No movies found for "{query}"
                </div>
            ) : (
                <div className="max-h-64 overflow-y-auto">
                    {results.map((result) => {
                        const title = result.title || result.name || 'Unknown';
                        const year = (result.release_date || result.first_air_date)?.split('-')[0] || '';
                        const typeLabel = result.media_type === 'tv' ? 'TV' : 'Movie';

                        return (
                            <button
                                type="button"
                                key={`${result.media_type}-${result.id}`}
                                onClick={() => handleSelect(result)}
                                className="w-full flex items-center gap-3 p-2 hover:bg-muted transition-colors text-left"
                            >
                                {/* Small Poster */}
                                <div className="w-10 h-14 bg-muted rounded overflow-hidden shrink-0">
                                    {result.poster_path ? (
                                        <img
                                            src={`${TMDB_THUMB_BASE}${result.poster_path}`}
                                            alt={title}
                                            className="w-full h-full object-cover"
                                        />
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">
                                            No img
                                        </div>
                                    )}
                                </div>

                                {/* Title and Info */}
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-foreground truncate">{title}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {typeLabel} {year && `· ${year}`}
                                    </p>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
