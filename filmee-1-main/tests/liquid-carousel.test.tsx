import React, { Profiler } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

import {
    LiquidCarousel,
    type CarouselMovie,
    type LiquidCarouselProps,
} from '../components/LiquidCarousel';

// Gesture physics are exercised with real browser input; these tests isolate UI policy.
const engine = vi.hoisted(() => {
    let root: HTMLElement;
    const listeners = new Map<string, Set<() => void>>();
    const model = {
        index: 0,
        ref: vi.fn((node: HTMLElement) => { root = node; }),
        emit: (event: string) => listeners.get(event)?.forEach(callback => callback()),
        rootNode: () => root,
        slideNodes: () => Array.from(root.querySelectorAll<HTMLElement>('.filmstrip-slide')),
        selectedScrollSnap: () => model.index,
        on: (event: string, callback: () => void) => { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event)!.add(callback); return model; },
        off: (event: string, callback: () => void) => { listeners.get(event)?.delete(callback); return model; },
        scrollNext: vi.fn(() => { model.index = 1; model.emit('settle'); }),
        scrollPrev: vi.fn(() => { model.index = 0; model.emit('settle'); }),
        autoplay: {
            play: vi.fn(() => model.emit('autoplay:play')),
            stop: vi.fn(() => model.emit('autoplay:stop')),
        },
    };
    return model;
});
vi.mock('embla-carousel-react', () => ({ default: () => [engine.ref, engine] }));
vi.mock('embla-carousel-autoplay', () => ({ default: () => engine.autoplay }));
vi.mock('framer-motion', () => ({ useReducedMotion: () => false }));
beforeEach(() => {
    vi.clearAllMocks();
    engine.index = 0;
    vi.stubGlobal('IntersectionObserver', class {
        constructor(private callback: (entries: unknown[]) => void) {}
        observe() { this.callback([{ isIntersecting: true, intersectionRatio: 1 }]); }
        disconnect() {}
    });
});
afterEach(() => vi.unstubAllGlobals());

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

    it('keeps one stable node per movie instead of duplicated loop copies', () => {
        const { container } = renderCarousel([baseMovie, secondMovie]);
        expect(container.querySelectorAll('.filmstrip-slide')).toHaveLength(2);
        expect(container.querySelectorAll('.filmstrip-poster img[src="/first-poster.jpg"]')).toHaveLength(1);
        expect(container.querySelectorAll('.filmstrip-backdrop')).toHaveLength(2);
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

    it('publishes a selected film only after the engine settles, without feeding state back into motion', () => {
        renderCarousel([baseMovie, secondMovie]);
        act(() => { engine.index = 1; engine.emit('select'); });
        expect(screen.getByLabelText('Movie 1 of 2')).toBeInTheDocument();
        act(() => engine.emit('settle'));
        expect(screen.getByLabelText('Movie 2 of 2')).toBeInTheDocument();
        expect(engine.scrollNext).not.toHaveBeenCalled();
        expect(engine.scrollPrev).not.toHaveBeenCalled();
    });

    it('delegates keyboard paging to the same engine', () => {
        renderCarousel([baseMovie, secondMovie]);
        fireEvent.keyDown(screen.getByRole('button', { name: 'Open First Feature' }), { key: 'ArrowRight' });
        expect(engine.scrollNext).toHaveBeenCalledWith(false);
        expect(screen.getByRole('button', { name: 'Open Second Feature' })).toHaveFocus();
        fireEvent.keyDown(screen.getByRole('button', { name: 'Open Second Feature' }), { key: 'ArrowLeft' });
        expect(engine.scrollPrev).toHaveBeenCalledWith(false);
        expect(screen.getByRole('button', { name: 'Open First Feature' })).toHaveFocus();
    });

    it('never restarts autoplay after manual interaction, including an engine reinitialization', () => {
        renderCarousel([baseMovie, secondMovie]);
        const carousel = screen.getByRole('region', { name: 'Trending movies' });
        expect(carousel).toHaveAttribute('data-autoplay', 'running');
        fireEvent.pointerDown(carousel, { pointerType: 'touch' });
        fireEvent.pointerUp(carousel, { pointerType: 'touch' });
        expect(carousel).toHaveAttribute('data-autoplay', 'paused');
        engine.autoplay.play.mockClear();
        act(() => engine.emit('reInit'));
        expect(engine.autoplay.play).not.toHaveBeenCalled();
    });

    it('does not commit React updates during continuous pointer movement', () => {
        const commits = vi.fn();
        render(<MemoryRouter><Profiler id="test" onRender={commits}><LiquidCarousel movies={[baseMovie, secondMovie]} showTrendingLabel /></Profiler></MemoryRouter>);
        const carousel = screen.getByRole('region', { name: 'Trending movies' });
        fireEvent.pointerDown(carousel, { pointerType: 'touch' });
        commits.mockClear();
        for (let index = 0; index < 40; index++) fireEvent.pointerMove(carousel, { pointerType: 'touch', clientX: index });
        expect(commits).not.toHaveBeenCalled();
    });

    it('passes the active movie to the click callback', () => {
        const onMovieClick = vi.fn();
        renderCarousel([baseMovie], { onMovieClick });

        const activeMovie = screen.getByRole('button', { name: 'Open First Feature' });
        fireEvent.click(activeMovie);

        expect(onMovieClick).toHaveBeenCalledOnce();
        expect(onMovieClick).toHaveBeenCalledWith(baseMovie);
    });

    it('retains the selected film when an image falls back or review metadata updates', () => {
        const { container, rerender } = renderCarousel([baseMovie, secondMovie]);
        act(() => { engine.index = 1; engine.emit('settle'); });
        fireEvent.error(container.querySelector('.filmstrip-poster img')!);
        rerender(<MemoryRouter><LiquidCarousel movies={[{ ...baseMovie, filmeeReviewCount: 3 }, secondMovie]} showTrendingLabel /></MemoryRouter>);
        expect(screen.getByLabelText('Movie 2 of 2')).toBeInTheDocument();
        expect(engine.scrollNext).not.toHaveBeenCalled();
        expect(engine.scrollPrev).not.toHaveBeenCalled();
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

    it('keeps the current film and viewport mounted during a background refresh', () => {
        const { rerender } = renderCarousel([baseMovie, secondMovie]);
        act(() => { engine.index = 1; engine.emit('settle'); });
        const viewport = screen.getByRole('region', { name: 'Trending movies' });
        const selected = screen.getByRole('button', { name: 'Open Second Feature' });
        rerender(<MemoryRouter><LiquidCarousel movies={[baseMovie, secondMovie]} showTrendingLabel isLoading /></MemoryRouter>);
        expect(screen.queryByRole('status', { name: 'Loading trending movies' })).not.toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Trending movies' })).toBe(viewport);
        expect(screen.getByRole('button', { name: 'Open Second Feature' })).toBe(selected);
    });
});
