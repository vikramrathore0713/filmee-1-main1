import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReviewComposerSurface } from '../components/ReviewComposerSurface';
import { StarRatingInput } from '../components/StarRating';
import { VerdictTag } from '../components/VerdictTag';
import type { ReviewRatingMode } from '../types';
import { getReviewRatingAccent, isValidReviewRating } from '../utils/reviewRating';

describe('alternative review ratings', () => {
    it('accepts every half-star step and rejects invalid or ambiguous values', () => {
        for (let rating = 0.5; rating <= 5; rating += 0.5) expect(isValidReviewRating(rating, 'stars')).toBe(true);
        for (const rating of [0, -1, 0.25, 2.75, 5.5, NaN, Infinity]) expect(isValidReviewRating(rating, 'stars')).toBe(false);
        expect(isValidReviewRating(3)).toBe(true);
        expect(isValidReviewRating(3.5)).toBe(false);
        expect(isValidReviewRating(5, 'reaction')).toBe(false);
    });

    it('switches methods instantly, clearing the other control even at the same numeric value', async () => {
        const user = userEvent.setup();
        function Composer() {
            const [rating, setRating] = React.useState(3);
            const [mode, setMode] = React.useState<ReviewRatingMode>('reaction');
            return <ReviewComposerSurface movie={{ title: 'King' }} rating={rating} ratingMode={mode}
                onRatingChange={(value, method = 'reaction') => { setRating(value); setMode(method); }}
                text="A thoughtful take." onTextChange={() => {}} isSpoiler={false} onSpoilerChange={() => {}} avatarSrc="/filmee-mark.svg" />;
        }
        render(<Composer />);
        const reaction = screen.getByRole('radio', { name: 'Recommended: Easy to pass along.' });
        const slider = screen.getByRole('slider', { name: 'Star rating' });
        expect(reaction).toBeChecked();
        expect(slider).toHaveAttribute('aria-valuenow', '0');
        expect(screen.getByText('OR')).toBeInTheDocument();
        slider.focus();
        await user.keyboard('{Home}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}');
        expect(slider).toHaveAttribute('aria-valuenow', '3');
        for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        await user.click(reaction);
        expect(reaction).toBeChecked();
        expect(slider).toHaveAttribute('aria-valuenow', '0');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it.each([[0.5, '#fb7185'], [2.5, '#fb7185'], [3, '#34d399'], [4, '#34d399'], [4.5, '#22d3ee'], [5, '#22d3ee']] as const)
        ('renders five stars with the existing rating palette for %s', (rating, accent) => {
            render(<VerdictTag rating={rating} ratingMode="stars" />);
            const row = screen.getByRole('img', { name: `${rating.toFixed(1)} out of 5 stars` });
            expect(row.style.getPropertyValue('--star-accent')).toBe(accent);
            expect(getReviewRatingAccent(rating, 'stars')).toBe(accent);
            expect(row.querySelectorAll('.rating-star-cell')).toHaveLength(5);
            const widths = Array.from(row.querySelectorAll<HTMLElement>('.rating-star-fill')).map(fill => fill.style.width);
            expect(widths).toEqual(Array.from({ length: 5 }, (_, index) => `${Math.min(1, Math.max(0, rating - index)) * 100}%`));
            expect(screen.queryByText('Recommended')).not.toBeInTheDocument();
        });

    it('retains legacy reactions and never relabels unknown old numeric ratings', () => {
        const { rerender, container } = render(<VerdictTag rating={3} />);
        expect(screen.getByText('Recommended')).toBeInTheDocument();
        rerender(<VerdictTag rating={3.5} />);
        expect(container).toBeEmptyDOMElement();
    });

    it('blocks star changes during submission', () => {
        const onChange = vi.fn();
        render(<StarRatingInput value={4.5} onChange={onChange} disabled />);
        const slider = screen.getByRole('slider');
        expect(slider).toHaveAttribute('aria-disabled', 'true');
        fireEvent.keyDown(slider, { key: 'End' });
        expect(onChange).not.toHaveBeenCalled();
    });
});
