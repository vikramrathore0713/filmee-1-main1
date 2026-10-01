import React from 'react';
import { Clapperboard } from 'lucide-react';

interface FilmPosterProps {
    src?: string;
    title: string;
    className?: string;
    imageClassName?: string;
    decorative?: boolean;
    eager?: boolean;
    sizes?: string;
}

const TMDB_IMAGE_PATTERN = /https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)(\/[^?#]+)/;

function getResponsivePoster(src?: string) {
    const match = src?.match(TMDB_IMAGE_PATTERN);
    if (!match) return { src, srcSet: undefined };
    const path = match[1];
    return {
        src: `https://image.tmdb.org/t/p/w342${path}`,
        srcSet: [92, 185, 342, 500].map(width => `https://image.tmdb.org/t/p/w${width}${path} ${width}w`).join(', '),
    };
}

/**
 * Canonical 2:3 film artwork primitive. Width is owned by the context so the
 * same poster treatment can move from the feed to discovery and profiles.
 */
export function FilmPoster({
    src,
    title,
    className = '',
    imageClassName = '',
    decorative = false,
    eager = false,
    sizes = '(max-width: 639px) 64px, 72px',
}: FilmPosterProps) {
    const [failed, setFailed] = React.useState(false);
    const responsive = getResponsivePoster(src);

    React.useEffect(() => setFailed(false), [src]);

    return (
        <span
            data-film-poster
            className={`relative block aspect-[2/3] overflow-hidden rounded-[var(--filmee-poster-radius)] border border-border/70 bg-muted ${className}`}
        >
            {src && !failed ? (
                <img
                    src={responsive.src}
                    srcSet={responsive.srcSet}
                    sizes={responsive.srcSet ? sizes : undefined}
                    alt={decorative ? '' : `${title} poster`}
                    loading={eager ? 'eager' : 'lazy'}
                    decoding="async"
                    className={`h-full w-full object-cover ${imageClassName}`}
                    onError={() => setFailed(true)}
                />
            ) : (
                <span className="flex h-full w-full items-center justify-center bg-[linear-gradient(145deg,var(--muted),var(--surface))] text-muted-foreground" aria-hidden="true">
                    <Clapperboard className="h-5 w-5" strokeWidth={1.6} />
                </span>
            )}
        </span>
    );
}
