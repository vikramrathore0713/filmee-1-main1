import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import {
    LiquidCarousel,
    type CarouselMovie,
    type LiquidCarouselProps,
} from '../components/LiquidCarousel';

const renderCarousel = (
    movies: CarouselMovie[],
    props: Partial<LiquidCarouselProps> = {},
) => render(
    <MemoryRouter>
        <LiquidCarousel movies={movies} showTrendingLabel {...props} />
    </MemoryRouter>,
);

const baseMovie: CarouselMovie = {
    id: 101,
    title: 'First Feature',
    year: 2026,
    rating: 8.74,
    poster: '/first-poster.jpg',
    image: '/first-fallback.jpg',
    backdrop: '/first-backdrop.jpg',
};

const secondMovie: CarouselMovie = {
    ...baseMovie,
    id: 202,
    title: 'Second Feature',
    poster: '/second-poster.jpg',
    image: '/second-fallback.jpg',
    backdrop: '/second-backdrop.jpg',
};

const installPointerCaptureStubs = (element: HTMLElement) => {
    Object.defineProperties(element, {
        setPointerCapture: { configurable: true, value: vi.fn() },
        hasPointerCapture: { configurable: true, value: vi.fn(() => true) },
        releasePointerCapture: { configurable: true, value: vi.fn() },
    });
};

describe('LiquidCarousel', () => {
    it('shows a bare percentage with an accessible viewer-score label', () => {
        const { container } = renderCarousel([baseMovie]);

        const score = screen.getByLabelText('Viewer score 87 percent');
        expect(score).toHaveTextContent('87%');
        expect(container).not.toHaveTextContent(String.fromCodePoint(0x2605));
    });

    it('hides Filmee review activity at zero and shows it when reviews exist', () => {
        const movieWithoutReviews: CarouselMovie = {
            ...baseMovie,
            filmeeReviewCount: 0,
        };
        const { rerender } = renderCarousel([movieWithoutReviews]);

        expect(screen.queryByText(/Filmee reviews?/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/no reviews/i)).not.toBeInTheDocument();

        const movieWithReviews: CarouselMovie = {
            ...baseMovie,
            filmeeReviewCount: 2,
            filmeeReviewerAvatars: ['/ava.jpg', '/ben.jpg'],
        };

        rerender(
            <MemoryRouter>
                <LiquidCarousel movies={[movieWithReviews]} showTrendingLabel />
            </MemoryRouter>,
        );

        expect(screen.getByText('2 Filmee reviews')).toBeInTheDocument();
    });

    it('falls back through the poster candidates when an image cannot load', async () => {
        const { container } = renderCarousel([baseMovie]);
        const getPoster = () => container.querySelector('.filmstrip-poster img');

        expect(getPoster()).toHaveAttribute('src', '/first-poster.jpg');
        fireEvent.error(getPoster()!);

        await waitFor(() => {
            expect(getPoster()).toHaveAttribute('src', '/first-fallback.jpg');
        });

        fireEvent.error(getPoster()!);
        await waitFor(() => {
            expect(getPoster()).toHaveAttribute('src', '/first-backdrop.jpg');
        });
    });

    it('tries each fallback once when the real slide and loop copy fail together', () => {
        const { container } = renderCarousel([baseMovie, secondMovie]);
        const copies = container.querySelectorAll('img[src="/first-poster.jpg"]');
        expect(copies).toHaveLength(2);
        act(() => copies.forEach(image => fireEvent.error(image)));
        expect(container.querySelectorAll('img[src="/first-fallback.jpg"]')).toHaveLength(2);
        expect(container.querySelector('.filmstrip-poster img[src="/first-backdrop.jpg"]')).not.toBeInTheDocument();
    });

    it('renders a compact full-pill filmstrip while exposing only the active slide by role', () => {
        const { container } = renderCarousel([baseMovie, secondMovie]);

        const carousel = screen.getByRole('region', { name: 'Trending movies' });
        expect(carousel).toHaveAttribute('aria-roledescription', 'carousel');
        expect(carousel).toHaveClass('h-[5.5rem]', 'sm:h-24');

        const activeSlide = screen.getByRole('button', { name: 'Open First Feature' });
        expect(activeSlide).toHaveAttribute('aria-hidden', 'false');
        expect(within(activeSlide).getByText('Trending')).toBeInTheDocument();
        expect(within(activeSlide).getByText('1/2')).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: /^Open / })).toHaveLength(1);
        expect(screen.queryByRole('button', { name: 'Open Second Feature' })).not.toBeInTheDocument();

        const adjacentSlide = container.querySelector<HTMLButtonElement>('button[aria-label="Open Second Feature"]');
        expect(adjacentSlide).toBeInTheDocument();
        expect(adjacentSlide).toHaveAttribute('aria-hidden', 'true');
        expect(adjacentSlide).toHaveAttribute('tabindex', '-1');
        expect(container.querySelector('img[src="/second-poster.jpg"]')).toBeInTheDocument();

        expect(screen.queryByRole('button', { name: /play|pause|next|previous/i })).not.toBeInTheDocument();
        expect(screen.getByLabelText('Movie 1 of 2')).toBeInTheDocument();
    });

    it('advances after 3800ms and stays still while the filmstrip is hovered', () => {
        Object.defineProperty(window, 'requestAnimationFrame', {
            configurable: true,
            writable: true,
            value: window.requestAnimationFrame,
        });
        vi.useFakeTimers();
        try {
            renderCarousel([baseMovie, secondMovie]);

            const carousel = screen.getByRole('region', { name: 'Trending movies' });
            expect(carousel).toHaveAttribute('data-autoplay', 'running');

            act(() => vi.advanceTimersByTime(3799));
            expect(screen.getByRole('button', { name: 'Open First Feature' })).toBeInTheDocument();
            expect(within(screen.getByRole('button', { name: 'Open First Feature' })).getByText('1/2')).toBeInTheDocument();

            act(() => vi.advanceTimersByTime(1));
            const secondSlide = screen.getByRole('button', { name: 'Open Second Feature' });
            expect(within(secondSlide).getByText('2/2')).toBeInTheDocument();

            fireEvent.pointerEnter(carousel, { pointerType: 'mouse' });
            expect(carousel).toHaveAttribute('data-autoplay', 'paused');
            expect(screen.getByLabelText('Movie 2 of 2')).toHaveAttribute('aria-live', 'polite');

            act(() => vi.advanceTimersByTime(3800));
            expect(screen.getByRole('button', { name: 'Open Second Feature' })).toBeInTheDocument();

            fireEvent.pointerLeave(carousel, { pointerType: 'mouse' });
            expect(carousel).toHaveAttribute('data-autoplay', 'running');

            act(() => vi.advanceTimersByTime(3800));
            expect(screen.getByRole('button', { name: 'Open First Feature' })).toBeInTheDocument();
            expect(within(screen.getByRole('button', { name: 'Open First Feature' })).getByText('1/2')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('supports right and left arrow keys from the focused movie', () => {
        renderCarousel([baseMovie, secondMovie]);

        const firstMovie = screen.getByRole('button', { name: 'Open First Feature' });
        firstMovie.focus();
        fireEvent.keyDown(firstMovie, { key: 'ArrowRight' });

        const secondMovieButton = screen.getByRole('button', { name: 'Open Second Feature' });
        expect(secondMovieButton).toBeInTheDocument();
        expect(within(secondMovieButton).getByText('2/2')).toBeInTheDocument();
        expect(screen.getByLabelText('Movie 2 of 2')).toBeInTheDocument();

        fireEvent.keyDown(secondMovieButton, { key: 'ArrowLeft' });
        const activeFirstMovie = screen.getByRole('button', { name: 'Open First Feature' });
        expect(activeFirstMovie).toBeInTheDocument();
        expect(within(activeFirstMovie).getByText('1/2')).toBeInTheDocument();
    });

    it('passes the active movie to the click callback', () => {
        const onMovieClick = vi.fn();
        renderCarousel([baseMovie], { onMovieClick });

        const activeMovie = screen.getByRole('button', { name: 'Open First Feature' });
        fireEvent.click(activeMovie);

        expect(onMovieClick).toHaveBeenCalledOnce();
        expect(onMovieClick).toHaveBeenCalledWith(baseMovie);
    });

    it('swipes to the next trend and suppresses the click produced by that drag', () => {
        const onMovieClick = vi.fn();
        renderCarousel([baseMovie, secondMovie], { onMovieClick });

        const firstMovie = screen.getByRole('button', { name: 'Open First Feature' });
        installPointerCaptureStubs(firstMovie);

        fireEvent.pointerDown(firstMovie, {
            pointerId: 1,
            pointerType: 'touch',
            isPrimary: true,
            clientX: 180,
            clientY: 20,
        });
        fireEvent.pointerMove(firstMovie, {
            pointerId: 1,
            pointerType: 'touch',
            isPrimary: true,
            clientX: 90,
            clientY: 22,
        });
        fireEvent.pointerUp(firstMovie, {
            pointerId: 1,
            pointerType: 'touch',
            isPrimary: true,
            clientX: 90,
            clientY: 22,
        });

        const activeMovie = screen.getByRole('button', { name: 'Open Second Feature' });
        expect(screen.getByLabelText('Movie 2 of 2')).toBeInTheDocument();

        fireEvent.click(activeMovie);
        expect(onMovieClick).not.toHaveBeenCalled();

        fireEvent.click(activeMovie);
        expect(onMovieClick).toHaveBeenCalledOnce();
        expect(onMovieClick).toHaveBeenCalledWith(secondMovie);
    });

    it('owns horizontal gestures and resumes autoplay after a touch is cancelled', () => {
        renderCarousel([baseMovie, secondMovie]);
        const carousel = screen.getByRole('region', { name: 'Trending movies' });
        const film = screen.getByRole('button', { name: 'Open First Feature' });
        expect(carousel).toHaveAttribute('data-navigation-swipe-ignore');
        expect(film).toHaveStyle({ touchAction: 'pan-y pinch-zoom' });
        fireEvent.pointerDown(film, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: 180, clientY: 30 });
        expect(carousel).toHaveAttribute('data-autoplay', 'paused');
        fireEvent.pointerCancel(film, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: 180, clientY: 30 });
        expect(carousel).toHaveAttribute('data-autoplay', 'running');
        expect(screen.getByRole('button', { name: 'Open First Feature' })).toBeInTheDocument();
    });

    it('swipes back from the visible film when an incoming animation is interrupted', () => {
        const { container } = renderCarousel([baseMovie, secondMovie, { ...baseMovie, id: 303, title: 'Last Feature' }]);
        const first = screen.getByRole('button', { name: 'Open First Feature' });
        fireEvent.keyDown(first, { key: 'ArrowRight' });
        expect(screen.getByRole('button', { name: 'Open Second Feature' })).toBeInTheDocument();
        // Its state now targets film two, but the rendered transition still shows film one.
        vi.stubGlobal('DOMMatrixReadOnly', class { m41 = -320; });
        try {
            fireEvent.pointerDown(first, { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: 80, clientY: 30 });
            expect(screen.getByRole('button', { name: 'Open First Feature' })).toBeInTheDocument();
            expect(container.querySelector('.filmstrip-track')).toHaveStyle({ transition: 'none' });
            fireEvent.pointerMove(first, { pointerId: 9, pointerType: 'touch', clientX: 170, clientY: 30 });
            fireEvent.pointerUp(first, { pointerId: 9, pointerType: 'touch', clientX: 170, clientY: 30 });
            expect(screen.getByRole('button', { name: 'Open Last Feature' })).toBeInTheDocument();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('ignores another pointer without cancelling the active swipe', () => {
        renderCarousel([baseMovie, secondMovie]);
        const film = screen.getByRole('button', { name: 'Open First Feature' });
        const carousel = screen.getByRole('region', { name: 'Trending movies' });
        fireEvent.pointerDown(film, { pointerId: 10, pointerType: 'touch', isPrimary: true, clientX: 180, clientY: 30 });
        fireEvent.pointerDown(film, { pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: 80, clientY: 30 });
        fireEvent.pointerUp(film, { pointerId: 11, pointerType: 'touch', clientX: 80, clientY: 30 });
        expect(carousel).toHaveAttribute('data-autoplay', 'paused');
        fireEvent.pointerMove(film, { pointerId: 10, pointerType: 'touch', clientX: 80, clientY: 30 });
        fireEvent.pointerUp(film, { pointerId: 10, pointerType: 'touch', clientX: 80, clientY: 30 });
        expect(screen.getByRole('button', { name: 'Open Second Feature' })).toBeInTheDocument();
        expect(carousel).toHaveAttribute('data-autoplay', 'running');
    });

    it('accepts swipes on exposed strip pixels outside the moving film button', () => {
        const onMovieClick = vi.fn();
        renderCarousel([baseMovie, secondMovie], { onMovieClick });
        const carousel = screen.getByRole('region', { name: 'Trending movies' });
        installPointerCaptureStubs(carousel);
        fireEvent.pointerDown(carousel, { pointerId: 12, pointerType: 'touch', isPrimary: true, clientX: 80, clientY: 1 });
        fireEvent.pointerMove(carousel, { pointerId: 12, pointerType: 'touch', clientX: 180, clientY: 1 });
        fireEvent.pointerUp(carousel, { pointerId: 12, pointerType: 'touch', clientX: 180, clientY: 1 });
        expect(screen.getByRole('button', { name: 'Open Second Feature' })).toBeInTheDocument();
        expect(onMovieClick).not.toHaveBeenCalled();
    });

    it('captures the stable movie button and ignores capture loss on a replaced child', () => {
        renderCarousel([baseMovie, secondMovie]);
        const film = screen.getByRole('button', { name: 'Open First Feature' });
        installPointerCaptureStubs(film);
        const poster = film.querySelector('.filmstrip-poster img')!;
        fireEvent.pointerDown(poster, { pointerId: 13, pointerType: 'touch', isPrimary: true, clientX: 80, clientY: 30 });
        expect(film.setPointerCapture).toHaveBeenCalledWith(13);
        fireEvent.lostPointerCapture(poster, { pointerId: 13, pointerType: 'touch', clientX: 80, clientY: 30 });
        expect(screen.getByRole('region', { name: 'Trending movies' })).toHaveAttribute('data-autoplay', 'paused');
        fireEvent.pointerMove(film, { pointerId: 13, pointerType: 'touch', clientX: 180, clientY: 30 });
        fireEvent.pointerUp(film, { pointerId: 13, pointerType: 'touch', clientX: 180, clientY: 30 });
        expect(screen.getByRole('button', { name: 'Open Second Feature' })).toBeInTheDocument();
    });

    it('locks vertical gestures to page scrolling instead of changing films', () => {
        renderCarousel([baseMovie, secondMovie]);
        const film = screen.getByRole('button', { name: 'Open First Feature' });
        fireEvent.pointerDown(film, { pointerId: 8, pointerType: 'touch', isPrimary: true, clientX: 180, clientY: 30 });
        fireEvent.pointerMove(film, { pointerId: 8, pointerType: 'touch', isPrimary: true, clientX: 182, clientY: 70 });
        // A diagonal finish does not steal a gesture already locked vertically.
        fireEvent.pointerUp(film, { pointerId: 8, pointerType: 'touch', isPrimary: true, clientX: 280, clientY: 75 });
        expect(screen.getByRole('button', { name: 'Open First Feature' })).toBeInTheDocument();
    });

    it('keeps loading and error states compact and retries after an error', () => {
        const onRetry = vi.fn();
        const { rerender } = renderCarousel([], { isLoading: true });

        expect(screen.getByRole('status', { name: 'Loading trending movies' }))
            .toHaveClass('h-[5.5rem]', 'sm:h-24');

        rerender(
            <MemoryRouter>
                <LiquidCarousel movies={[]} showTrendingLabel error onRetry={onRetry} />
            </MemoryRouter>,
        );

        expect(screen.getByRole('alert')).toHaveClass('h-[5.5rem]', 'sm:h-24');
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(onRetry).toHaveBeenCalledOnce();
    });
});
