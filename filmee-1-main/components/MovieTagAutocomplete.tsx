import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2 } from 'lucide-react';
import { MovieTag } from '../types';
import { TMDB_BACKDROP_BASE, TMDB_IMAGE_BASE } from '../mockDb';
import { searchTaggableTitles, type TaggableTitleResult } from '../services/taggableTitleSearch';

const TMDB_THUMB_BASE = "https://image.tmdb.org/t/p/w92";

interface MovieTagAutocompleteProps {
    query: string;
    onSelect: (movie: MovieTag) => void;
    onClose: () => void;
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
    const [results, setResults] = useState<TaggableTitleResult[]>([]);
    const [loading, setLoading] = useState(false);
    const [refining, setRefining] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState(false);
    const [retryKey, setRetryKey] = useState(0);
    const [pagination, setPagination] = useState({ lastPage: 0, totalPages: 0 });
    const controllerRef = useRef<AbortController | null>(null);
    const pendingMoreRef = useRef(false);
    const scrollRef = useRef<HTMLDivElement>(null);
    const nextPageRef = useRef<HTMLDivElement>(null);
    const hasMore = pagination.lastPage < pagination.totalPages;

    // Debounced search
    useEffect(() => {
        setResults([]);
        setPagination({ lastPage: 0, totalPages: 0 });
        setLoadingMore(false);
        setError(false);
        pendingMoreRef.current = false;
        if (!query || query.length < 2) {
            setLoading(false);
            setRefining(false);
            return;
        }

        const controller = new AbortController();
        controllerRef.current = controller;
        let active = true;
        setLoading(true);
        setRefining(true);
        const timer = setTimeout(async () => {
            try {
                const publish = (page: Awaited<ReturnType<typeof searchTaggableTitles>>) => {
                    if (!active) return;
                    setResults(page.results);
                    setPagination({ lastPage: page.lastPage, totalPages: page.totalPages });
                    if (page.results.length) setLoading(false);
                };
                const page = await searchTaggableTitles(query, { signal: controller.signal, onResults: publish });
                publish(page);
            } catch (error) {
                if (controller.signal.aborted) return;
                console.error("Movie search failed:", error);
                if (active) setError(true);
            } finally {
                if (active) { setLoading(false); setRefining(false); }
            }
        }, 300);

        return () => {
            active = false;
            clearTimeout(timer);
            controller.abort();
        };
    }, [query, retryKey]);

    const loadMore = useCallback(async () => {
        const controller = controllerRef.current;
        if (!controller || controller.signal.aborted || loading || refining || pendingMoreRef.current || !hasMore) return;
        pendingMoreRef.current = true;
        setLoadingMore(true);
        setError(false);
        try {
            const page = await searchTaggableTitles(query, {
                signal: controller.signal,
                startPage: pagination.lastPage + 1,
                pages: 1,
            });
            if (controller.signal.aborted || controllerRef.current !== controller) return;
            setResults(current => {
                const keys = new Set(current.map(result => `${result.media_type}:${result.id}`));
                return [...current, ...page.results.filter(result => !keys.has(`${result.media_type}:${result.id}`))];
            });
            setPagination({ lastPage: page.lastPage, totalPages: page.totalPages });
        } catch {
            if (!controller.signal.aborted && controllerRef.current === controller) setError(true);
        } finally {
            if (controllerRef.current === controller) {
                pendingMoreRef.current = false;
                setLoadingMore(false);
            }
        }
    }, [query, pagination.lastPage, loading, refining, hasMore]);

    useEffect(() => {
        if (!hasMore || loading || refining || loadingMore || error || !results.length
            || !nextPageRef.current || !scrollRef.current || typeof IntersectionObserver === 'undefined') return;
        let active = true;
        const observer = new IntersectionObserver(entries => {
            if (active && entries.some(entry => entry.isIntersecting)) void loadMore();
        }, { root: scrollRef.current, rootMargin: '120px 0px' });
        observer.observe(nextPageRef.current);
        return () => { active = false; observer.disconnect(); };
    }, [hasMore, loading, refining, loadingMore, error, results.length, pagination.lastPage, loadMore]);

    const handleSelect = (result: TaggableTitleResult) => {
        const title = result.title || result.name || '';
        const year = (result.release_date || result.first_air_date)?.split('-')[0] || '';
        const movieTag: MovieTag = {
            id: String(result.id),
            title: title,
            tagName: normalizeMovieTag(title),
            media_type: result.media_type as 'movie' | 'tv',
            poster: result.poster_path ? `${TMDB_IMAGE_BASE}${result.poster_path}` : undefined,
            ...(result.backdrop_path ? { backdrop: `${TMDB_BACKDROP_BASE}${result.backdrop_path}` } : {}),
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
            ) : error && !results.length && !hasMore ? (
                <div role="status" className="p-3 text-center text-sm text-muted-foreground">
                    <p>Couldn’t search titles.</p>
                    <button type="button" onClick={() => setRetryKey(current => current + 1)} className="min-h-11 px-3 hover:bg-muted">
                        Retry title search
                    </button>
                </div>
            ) : results.length === 0 && !hasMore ? (
                <div className="p-3 text-sm text-muted-foreground text-center">
                    No movies found for "{query}"
                </div>
            ) : (
                <div ref={scrollRef} data-title-search-results className="max-h-[min(22rem,45dvh)] overflow-y-auto overscroll-contain">
                    {results.map((result) => {
                        const title = result.title || result.name || 'Unknown';
                        const year = (result.release_date || result.first_air_date)?.split('-')[0] || '';
                        const typeLabel = result.media_type === 'tv' ? 'TV' : 'Movie';

                        return (
                            <button
                                type="button"
                                key={`${result.media_type}-${result.id}`}
                                data-poster-pressable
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
                    {hasMore && (
                        <div ref={nextPageRef} className="p-2 text-center text-sm text-muted-foreground">
                            {loadingMore ? (
                                <span role="status">Loading more titles…</span>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => void loadMore()}
                                    className="min-h-11 w-full rounded-lg px-3 hover:bg-muted"
                                >
                                    {error ? 'Retry loading titles' : 'More titles'}
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
