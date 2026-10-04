import React from 'react';
import { getReviewVerdictOption } from '../utils/reviewVerdict';
import type { ReviewRatingMode } from '../types';
import { StarRatingDisplay } from './StarRating';

interface VerdictTagProps {
    rating: number;
    ratingMode?: ReviewRatingMode;
    variant?: 'feed' | 'detail';
}

/** A compact editorial stamp for the verdict on a published review. */
export function VerdictTag({ rating, ratingMode = 'reaction', variant = 'feed' }: VerdictTagProps) {
    if (ratingMode === 'stars') return <StarRatingDisplay rating={rating} variant={variant} />;
    const verdict = getReviewVerdictOption(rating);
    if (!verdict) return null;

    const isDetail = variant === 'detail';

    return (
        <span
            data-verdict-variant={variant}
            className={`relative inline-flex shrink-0 items-center overflow-hidden whitespace-nowrap rounded-md border font-black uppercase shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] ${
                isDetail
                    ? 'h-8 pl-3.5 pr-3 text-[11px] tracking-[0.08em] text-foreground'
                    : 'h-7 pl-3 pr-2.5 text-[10px] tracking-[0.075em] text-foreground'
            }`}
            style={{
                '--verdict-accent': verdict.accent,
                background: `var(--feed-verdict-background, linear-gradient(90deg, ${verdict.accent}1f 0%, ${verdict.accent}0b 68%, transparent 100%))`,
                borderColor: `var(--feed-verdict-border, ${verdict.accent}4a)`,
                color: 'var(--feed-verdict-color, var(--foreground))',
            } as React.CSSProperties}
        >
            <span
                className="absolute inset-y-1 left-1 w-0.5 rounded-full"
                style={{ backgroundColor: verdict.accent }}
                aria-hidden="true"
            />
            {verdict.label}
        </span>
    );
}
