import React from 'react';
import { Check, Flame } from 'lucide-react';
import { useMovieInterestMotion } from './useMovieInterestMotion';

interface MovieInterestButtonProps {
    count: number;
    interested: boolean;
    disabled?: boolean;
    pending?: boolean;
    actionRevision?: number;
    className?: string;
    idleLabel?: string;
    ariaLabel?: string;
    showCount?: boolean;
    onClick: React.MouseEventHandler<HTMLButtonElement>;
}

export function MovieInterestButton({
    count,
    interested,
    disabled = false,
    pending = false,
    actionRevision = 0,
    className = '',
    idleLabel = 'Interested',
    ariaLabel,
    showCount = true,
    onClick,
}: MovieInterestButtonProps) {
    const safeCount = Math.max(0, count);
    const countLabel = `${safeCount.toLocaleString()} ${safeCount === 1 ? 'person is' : 'people are'} interested`;
    const displayCount = safeCount >= 1000
        ? new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(safeCount)
        : safeCount.toLocaleString();
    // Pending saves lock duplicate taps while the accepted optimistic add still
    // gets the same activation feedback as the movie details action.
    const { buttonRef, svgRef, orbitRef, pulseRef } = useMovieInterestMotion(interested, actionRevision, disabled);

    return (
        <button
            ref={buttonRef}
            type="button"
            onClick={onClick}
            disabled={disabled || pending}
            aria-busy={pending || undefined}
            aria-pressed={interested}
            aria-label={ariaLabel || `${interested ? 'Remove interest' : 'Mark as interested'}. ${countLabel} on Filmee`}
            className={`movie-interest-button ${className}`.trim()}
            data-interested={interested ? 'true' : 'false'}
        >
            <svg ref={svgRef} className="movie-interest-orbit" viewBox="0 0 320 46" aria-hidden="true" focusable="false">
                <g ref={orbitRef}>
                    {[12, 9, 6, 3, 1].map((length, index) => (
                        <rect key={length} x="1.5" y="1.5" width="317" height="43" rx="21.5" pathLength="100"
                            fill="none" stroke={index === 4 ? '#eee5ff' : 'var(--primary)'}
                            strokeWidth={index === 4 ? 1.2 : 1} strokeLinecap="round"
                            strokeDasharray={`${length / 2} ${100 - length} ${length / 2} 0`}
                            opacity={[0.12, 0.2, 0.35, 0.65, 1][index]} />
                    ))}
                </g>
            </svg>
            <span ref={pulseRef} className="movie-interest-pulse" aria-hidden="true" />
            <span className="movie-interest-copy">
                <span className="movie-interest-title" aria-hidden="true">
                    <span className="movie-interest-label movie-interest-label-idle">
                        <Flame className="movie-interest-icon" /><span className="movie-interest-label-text">{idleLabel}</span>
                    </span>
                    <span className="movie-interest-label movie-interest-label-selected">
                        <Check className="movie-interest-icon movie-interest-check" /><span className="movie-interest-label-text">Interested</span>
                    </span>
                </span>
                {showCount && <span className="movie-interest-count" aria-live="polite">
                    · {displayCount}
                </span>}
            </span>
        </button>
    );
}

export default MovieInterestButton;
