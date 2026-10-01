import React from 'react';
import { ImageWithFallback } from './ImageWithFallback';

interface FilmPosterProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
    src?: string;
    title: string;
}

export function FilmPoster({ src, title, className = '', ...props }: FilmPosterProps) {
    return (
        <span className={`poster-depth block aspect-[2/3] overflow-hidden rounded-lg bg-muted ${className}`}>
            <ImageWithFallback
                src={src}
                alt={`${title} poster`}
                className="h-full w-full object-cover"
                sizes="(max-width: 640px) 64px, 72px"
                {...props}
            />
        </span>
    );
}

