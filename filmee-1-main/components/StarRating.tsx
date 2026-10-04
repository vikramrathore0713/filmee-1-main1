import React from 'react';
import { getStarRatingAccent, isValidReviewRating, REVIEW_STAR_POLYGON } from '../utils/reviewRating';
import '../src/styles/star-rating.css';

function StarGlyph({ filled = false }: { filled?: boolean }) {
    return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <polygon points={REVIEW_STAR_POLYGON} fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
    </svg>;
}

function StarCells({ rating, active = false }: { rating: number; active?: boolean }) {
    return <>{[1, 2, 3, 4, 5].map(star => {
        const fill = Math.min(1, Math.max(0, rating - star + 1));
        return <span key={star} className="rating-star-cell" data-active={active && Math.ceil(rating) === star} aria-hidden="true">
            <span className="rating-star-shape">
                <span className="rating-star-outline"><StarGlyph /></span>
                <span className="rating-star-fill" style={{ width: `${fill * 100}%` }}><StarGlyph filled /></span>
            </span>
        </span>;
    })}</>;
}

export function StarRatingDisplay({ rating, variant = 'feed' }: { rating: number; variant?: 'feed' | 'detail' }) {
    if (!isValidReviewRating(rating, 'stars')) return null;
    return <span className={`review-stars review-stars-${variant}`} role="img" aria-label={`${rating.toFixed(1)} out of 5 stars`}
        data-star-rating={rating} style={{ '--star-accent': getStarRatingAccent(rating) } as React.CSSProperties}>
        <StarCells rating={rating} />
    </span>;
}

export function StarRatingInput({ value, onChange, disabled = false }: {
    value: number;
    onChange: (rating: number) => void;
    disabled?: boolean;
}) {
    const [dragging, setDragging] = React.useState(false);
    const pointerRef = React.useRef<number | null>(null);
    const valueRef = React.useRef(value);
    const lastHapticRef = React.useRef(0);
    const hintId = React.useId();
    valueRef.current = value;

    const select = (next: number) => {
        if (disabled || next === valueRef.current) return;
        valueRef.current = next;
        onChange(next);
        const now = Date.now();
        if (now - lastHapticRef.current >= 40 && typeof navigator.vibrate === 'function'
            && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            lastHapticRef.current = now;
            try { navigator.vibrate(5); } catch { /* Haptics are a progressive enhancement. */ }
        }
    };

    const selectAtPointer = (event: React.PointerEvent<HTMLDivElement>) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (!bounds.width) return;
        const position = Math.max(0, Math.min(9, Math.floor((event.clientX - bounds.left) / bounds.width * 10)));
        select((position + 1) / 2);
    };

    const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
        if (pointerRef.current !== event.pointerId) return;
        pointerRef.current = null;
        setDragging(false);
        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    };

    return <div className="star-rating-option">
        <div className="review-stars review-stars-input" role="slider" tabIndex={disabled ? -1 : 0}
            aria-label="Star rating" aria-valuemin={0} aria-valuemax={5} aria-valuenow={value}
            aria-valuetext={value ? `${value.toFixed(1)} out of 5 stars` : 'No star rating selected'}
            aria-orientation="horizontal" aria-disabled={disabled} aria-describedby={hintId}
            data-star-rating={value} data-dragging={dragging}
            style={{ '--star-accent': value ? getStarRatingAccent(value) : 'var(--muted-foreground)' } as React.CSSProperties}
            onPointerDown={event => {
                if (disabled || !event.isPrimary || event.button !== 0) return;
                event.currentTarget.focus({ preventScroll: true });
                pointerRef.current = event.pointerId;
                event.currentTarget.setPointerCapture?.(event.pointerId);
                setDragging(true);
                selectAtPointer(event);
            }}
            onPointerMove={event => { if (pointerRef.current === event.pointerId) selectAtPointer(event); }}
            onPointerUp={event => { if (pointerRef.current === event.pointerId) selectAtPointer(event); endDrag(event); }}
            onPointerCancel={endDrag}
            onLostPointerCapture={() => { pointerRef.current = null; setDragging(false); }}
            onKeyDown={event => {
                if (disabled) return;
                let next: number;
                if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(5, value + 0.5);
                else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = Math.max(0.5, value - 0.5);
                else if (event.key === 'Home') next = 0.5;
                else if (event.key === 'End') next = 5;
                else return;
                event.preventDefault();
                select(next);
            }}>
            <StarCells rating={value} active={dragging} />
        </div>
        <p id={hintId} className="star-rating-hint">
            {value ? <><span className="star-rating-value">{value.toFixed(1)}</span><span> / 5</span></> : 'Tap or slide to rate'}
        </p>
    </div>;
}
