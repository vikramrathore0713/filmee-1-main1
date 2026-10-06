import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMovieInterestBurst, MovieInterestTicket } from '../components/movie-details/MovieInterestTicket';

function measuredElement(left: number, top: number, width = 40, height = 32) {
    const element = document.createElement('span');
    element.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} });
    document.body.append(element);
    return element;
}

describe('movie interest ticket', () => {
    afterEach(() => {
        document.querySelectorAll('[data-test-interest-element]').forEach(element => element.remove());
        vi.useRealTimers();
    });

    const origin = () => {
        const element = measuredElement(100, 200, 200, 46);
        element.setAttribute('data-test-interest-element', '');
        return element;
    };
    const target = (left = 600, top = 650) => {
        const element = measuredElement(left, top);
        element.setAttribute('data-test-interest-element', '');
        element.setAttribute('data-profile-interest-target', '');
        return element;
    };

    it('measures the interested button and visible profile icon centers in viewport coordinates', () => {
        const start = origin();
        target();
        expect(createMovieInterestBurst(start, 7)).toEqual({ id: 7, x: 200, y: 223, destinationX: 620, destinationY: 666 });
    });

    it('skips hidden retained navigation and lands at the visible profile icon', () => {
        const start = origin();
        target().setAttribute('aria-hidden', 'true');
        target().setAttribute('inert', '');
        target().style.display = 'none';
        target().style.opacity = '0';
        target(800).style.visibility = 'hidden';
        target(1000, 900);
        target(20, 400);
        expect(createMovieInterestBurst(start, 1)).toEqual({ id: 1, x: 200, y: 223, destinationX: 40, destinationY: 416 });
    });

    it('does not animate an offscreen, detached, or hidden button or a missing profile navigation', () => {
        const start = origin();
        expect(createMovieInterestBurst(start, 1)).toBeNull();
        target();
        start.style.visibility = 'hidden';
        expect(createMovieInterestBurst(start, 1)).toBeNull();
        start.style.visibility = '';
        start.getBoundingClientRect = () => ({ left: 100, top: -100, width: 200, height: 46 } as DOMRect);
        expect(createMovieInterestBurst(start, 1)).toBeNull();
        start.remove();
        expect(createMovieInterestBurst(start, 1)).toBeNull();
    });

    it('continues through page scroll, dismisses on resize, and cleans up on unmount', () => {
        vi.useFakeTimers();
        const onComplete = vi.fn();
        const { unmount } = render(<MovieInterestTicket burst={{ id: 1, x: 200, y: 223, destinationX: 620, destinationY: 666 }} onComplete={onComplete} />);
        expect(document.body.querySelector('[data-interest-burst]')).toHaveAttribute('aria-hidden', 'true');
        act(() => window.dispatchEvent(new Event('scroll')));
        expect(onComplete).not.toHaveBeenCalled();
        act(() => window.dispatchEvent(new Event('resize')));
        expect(onComplete).toHaveBeenCalledTimes(1);
        unmount();
        onComplete.mockClear();
        act(() => {
            window.dispatchEvent(new Event('scroll'));
            window.dispatchEvent(new Event('resize'));
            vi.advanceTimersByTime(1700);
        });
        expect(onComplete).not.toHaveBeenCalled();
        expect(document.body.querySelector('[data-interest-burst]')).toBeNull();
    });

    it('eventually completes even when animation frames do not advance', () => {
        vi.useFakeTimers();
        const onComplete = vi.fn();
        render(<MovieInterestTicket burst={{ id: 1, x: 200, y: 223, destinationX: 620, destinationY: 666 }} onComplete={onComplete} />);
        act(() => vi.advanceTimersByTime(1600));
        expect(onComplete).toHaveBeenCalled();
    });
});
