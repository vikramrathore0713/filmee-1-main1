import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { LiquidCarousel, type CarouselMovie } from '../components/LiquidCarousel';

const renderCarousel = (movies: CarouselMovie[]) => render(
    <MemoryRouter>
        <LiquidCarousel movies={movies} showTrendingLabel />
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

describe('LiquidCarousel', () => {
    it('formats the movie score as a percentage without star or TMDB copy', () => {
        const { container } = renderCarousel([baseMovie]);

        expect(screen.getByText('87%')).toBeInTheDocument();
        expect(screen.getByLabelText('Movie score 87 percent')).toBeInTheDocument();
        expect(screen.queryByText(/tmdb/i)).not.toBeInTheDocument();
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
        const getPoster = () => container.querySelector('img:not([aria-hidden="true"])');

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

    it('renders one full-width movie card without labels, a visible counter, or a next-card peek', () => {
        const secondMovie: CarouselMovie = {
            ...baseMovie,
            id: 202,
            title: 'Second Feature',
            poster: '/second-poster.jpg',
            backdrop: '/second-backdrop.jpg',
        };
        const { container } = renderCarousel([baseMovie, secondMovie]);

        const activeCard = screen.getByRole('button', { name: 'Open First Feature' });
        expect(activeCard).toHaveClass('w-full');
        expect(screen.getAllByRole('button', { name: /^Open / })).toHaveLength(1);
        expect(screen.queryByRole('button', { name: 'Open Second Feature' })).not.toBeInTheDocument();
        expect(screen.queryByText('Second Feature')).not.toBeInTheDocument();
        expect(container.querySelector('img[src="/second-backdrop.jpg"]')).not.toBeInTheDocument();
        expect(screen.queryByText(/trending now|coming soon/i)).not.toBeInTheDocument();
        expect(screen.queryByText('1 / 2')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /preview next|peek/i })).not.toBeInTheDocument();
    });

    it('provides accessible previous and next controls that change the active movie', async () => {
        const user = userEvent.setup();
        const secondMovie: CarouselMovie = {
            ...baseMovie,
            id: 202,
            title: 'Second Feature',
        };

        renderCarousel([baseMovie, secondMovie]);

        const previousButton = screen.getByRole('button', { name: 'Previous movie' });
        const nextButton = screen.getByRole('button', { name: 'Next movie' });
        expect(previousButton).toBeEnabled();
        expect(nextButton).toBeEnabled();

        await user.click(nextButton);
        expect(screen.getByRole('button', { name: 'Open Second Feature' })).toBeInTheDocument();
        expect(screen.getByLabelText('Movie 2 of 2')).toBeInTheDocument();

        await user.click(previousButton);
        expect(screen.getByRole('button', { name: 'Open First Feature' })).toBeInTheDocument();
        expect(screen.getByLabelText('Movie 1 of 2')).toBeInTheDocument();
    });
});
