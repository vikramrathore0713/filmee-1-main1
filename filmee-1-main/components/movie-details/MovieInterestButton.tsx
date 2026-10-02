import React from 'react';
import { Flame, LoaderCircle } from 'lucide-react';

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
            <span className="movie-interest-copy">
                <span className="movie-interest-title">
                    {busy
                        ? <LoaderCircle className="movie-interest-loader" aria-hidden="true" />
                        : <Flame className="movie-interest-icon" aria-hidden="true" />}
                    {interested ? 'You’re interested' : 'Mark as interested'}
                </span>
                <span className="movie-interest-subtitle" aria-live="polite">
                    {safeCount > 0
                        ? `${safeCount.toLocaleString()} Interested`
                        : 'Join the anticipation'}
                </span>
            </span>
        </button>
    );
}

export default MovieInterestButton;
