import React, { useState } from 'react';
import { User } from 'lucide-react';

interface ImageWithFallbackProps extends React.ImgHTMLAttributes<HTMLImageElement> {
    src?: string;
    alt?: string;
    className?: string;
    fallbackSrc?: string;
}

export function ImageWithFallback({ src, alt, fallbackSrc, className, ...props }: ImageWithFallbackProps) {
    const [error, setError] = useState(false);

    if (error || !src) {
        if (fallbackSrc) {
            return <img src={fallbackSrc} alt={alt} className={className} {...props} />;
        }
        return (
            <div className={`flex items-center justify-center bg-muted text-muted-foreground ${className}`}>
                <User className="w-1/2 h-1/2" />
            </div>
        );
    }

    return (
        <img
            src={src}
            alt={alt}
            className={className}
            onError={() => setError(true)}
            {...props}
        />
    );
}
