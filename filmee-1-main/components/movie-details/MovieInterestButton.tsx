import React from 'react';
import { LoaderCircle, Sparkles } from 'lucide-react';

interface MovieInterestButtonProps {
    count: number;
    interested: boolean;
    busy?: boolean;
    disabled?: boolean;
    onClick: () => void;
}

export function MovieInterestButton({
    count,
    interested,
    busy = false,
    disabled = false,
    onClick,
}: MovieInterestButtonProps) {
    const safeCount = Math.max(0, count);
    const countLabel = `${safeCount.toLocaleString()} ${safeCount === 1 ? 'person is' : 'people are'} interested`;

    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled || busy}
            aria-pressed={interested}
            aria-busy={busy || undefined}
            aria-label={`${interested ? 'Remove interest' : 'Mark as interested'}. ${countLabel}`}
            className="movie-interest-button"
            data-interested={interested ? 'true' : 'false'}
        >
            <span className="movie-interest-aurora" aria-hidden="true" />
            <span className="movie-interest-signal" aria-hidden="true">
                <span className="movie-interest-orbit" />
                {busy
                    ? <LoaderCircle className="movie-interest-loader" />
                    : <Sparkles className="movie-interest-icon" />}
            </span>
            <span className="movie-interest-copy">
                <span className="movie-interest-title">
                    {interested ? 'You’re interested' : 'Mark as interested'}
                </span>
                <span className="movie-interest-subtitle">
                    {interested ? 'On your release radar' : 'Follow the anticipation'}
                </span>
            </span>
            <span className="movie-interest-count" aria-live="polite">
                <span className="movie-interest-count-value">{safeCount.toLocaleString()}</span>
                <span className="movie-interest-count-label">Interested</span>
            </span>
        </button>
    );
}

export default MovieInterestButton;
