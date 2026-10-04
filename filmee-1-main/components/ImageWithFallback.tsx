import React, { useEffect, useState } from 'react';
import { Clapperboard, User } from 'lucide-react';

interface ImageWithFallbackProps extends React.ImgHTMLAttributes<HTMLImageElement> {
    src?: string;
    alt?: string;
    className?: string;
    fallbackSrc?: string;
    fallbackIcon?: 'user' | 'film';
}

const TMDB_IMAGE_PATTERN = /https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)(\/[^?#]+)/;

const getTmdbResponsiveAttributes = (src?: string) => {
    const match = src?.match(TMDB_IMAGE_PATTERN);
    if (!match) return {};

    const path = match[1];
    const widths = [92, 185, 342, 500, 780, 1280];
    return {
        src: `https://image.tmdb.org/t/p/w780${path}`,
        srcSet: widths.map((width) => `https://image.tmdb.org/t/p/w${width}${path} ${width}w`).join(', '),
    };
};

export function ImageWithFallback({ src, alt, fallbackSrc, fallbackIcon = 'user', className, ...props }: ImageWithFallbackProps) {
    const [error, setError] = useState(false);
    const [fallbackFailed, setFallbackFailed] = useState(false);
    const usingFallback = error || !src;
    const imageSrc = usingFallback ? (fallbackFailed ? undefined : fallbackSrc) : src;
    const responsive = getTmdbResponsiveAttributes(imageSrc);

    // An avatar that failed once must retry when its owner uploads a new one.
    // Without this reset, mounted profile and feed cards stay permanently on
    // their fallback even after receiving a fresh download URL.
    useEffect(() => {
        setError(false);
        setFallbackFailed(false);
    }, [src, fallbackSrc]);

    if (!imageSrc) {
        return (
            <div className={`flex items-center justify-center bg-muted text-muted-foreground ${className}`}>
                {fallbackIcon === 'film'
                    ? <Clapperboard className="h-7 w-7" strokeWidth={1.5} />
                    : <User className="h-1/2 w-1/2" />}
            </div>
        );
    }

    return (
        <img
            src={responsive.src || imageSrc}
            srcSet={props.srcSet || responsive.srcSet}
            sizes={props.sizes || (responsive.srcSet ? '(max-width: 640px) 100vw, 50vw' : undefined)}
            alt={alt}
            className={className}
            onError={() => usingFallback ? setFallbackFailed(true) : setError(true)}
            loading={props.loading || 'lazy'}
            decoding={props.decoding || 'async'}
            {...props}
        />
    );
}
