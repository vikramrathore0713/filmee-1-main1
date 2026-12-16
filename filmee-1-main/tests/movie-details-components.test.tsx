import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { MovieMediaSection } from '../components/movie-details/MovieMediaSection';
import { MovieReviewsSection } from '../components/movie-details/MovieReviewsSection';
import type { Review } from '../types';

const review: Review = {
    id: 'review-1',
    movieId: '550',
    movieTitle: 'Fight Club',
    moviePoster: '/poster.jpg',
    rating: 4,
    userId: 'user-1',
    userDisplayName: 'Ava Stone',
    userUsername: 'avastone',
    text: 'Sharp, confident, and impossible to ignore.',
    createdAt: '2026-07-12T12:00:00.000Z',
    likes: 2,
    likedBy: [],
    comments: 1,
    reposts: 0,
    repostedBy: [],
};

describe('movie details sections', () => {
    it('renders no review section or empty-state copy when a movie has no Filmee reviews', () => {
        const { container } = render(<MovieReviewsSection reviews={[]} />);

        expect(container).toBeEmptyDOMElement();
        expect(screen.queryByText(/no reviews/i)).not.toBeInTheDocument();
    });

    it('renders an existing Filmee review compactly', () => {
        render(<MovieReviewsSection reviews={[review]} />);

        expect(screen.getByRole('heading', { name: 'Filmee reviews' })).toBeInTheDocument();
        expect(screen.getByText(review.text)).toBeInTheDocument();
        expect(screen.getByText('This is cinema')).toBeInTheDocument();
    });

    it('keeps backdrops and posters distinct inside Photos', async () => {
        const user = userEvent.setup();
        render(
            <MovieMediaSection
                photos={[
                    { id: 'backdrop', imageUrl: '/backdrop.jpg', alt: 'Backdrop one', orientation: 'landscape', kind: 'backdrop' },
                    { id: 'poster', imageUrl: '/poster.jpg', alt: 'Poster one', orientation: 'portrait', kind: 'poster' },
                ]}
            />,
        );

        expect(screen.getByRole('button', { name: /All/ })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('img', { name: 'Backdrop one' })).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Poster one' })).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: /Posters/ }));

        expect(screen.getByRole('button', { name: /Posters/ })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.queryByRole('img', { name: 'Backdrop one' })).not.toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Poster one' })).toBeInTheDocument();
    });

    it('reports only the number of media items actually rendered', async () => {
        const user = userEvent.setup();
        const backdrops = Array.from({ length: 76 }, (_, index) => ({
            id: `backdrop-${index}`,
            imageUrl: `/backdrop-${index}.jpg`,
            alt: `Backdrop ${index + 1}`,
            orientation: 'landscape' as const,
            kind: 'backdrop' as const,
        }));
        const posters = Array.from({ length: 221 }, (_, index) => ({
            id: `poster-${index}`,
            imageUrl: `/poster-${index}.jpg`,
            alt: `Poster ${index + 1}`,
            orientation: 'portrait' as const,
            kind: 'poster' as const,
        }));

        render(<MovieMediaSection photos={[...backdrops, ...posters]} maxPhotos={10} />);

        expect(screen.getByRole('tab', { name: /Photos/ })).toHaveTextContent('Photos10');
        expect(screen.getByRole('button', { name: /Backdrops/ })).toHaveTextContent('Backdrops10');
        expect(screen.getByRole('button', { name: /Posters/ })).toHaveTextContent('Posters10');
        expect(screen.getAllByRole('img')).toHaveLength(10);

        await user.click(screen.getByRole('button', { name: /Posters/ }));

        expect(screen.getByRole('tab', { name: /Photos/ })).toHaveTextContent('Photos10');
        expect(screen.getAllByRole('img')).toHaveLength(10);
    });
});

it('makes a large gallery accessible beyond the first batch of lazy images', async () => {
    const user = userEvent.setup();
    const photos = Array.from({ length: 70 }, (_, i) => ({ imageUrl: '/' + i + '.jpg', alt: 'Still ' + i }));
    render(<MovieMediaSection photos={photos} />);
    expect(screen.getByRole('img', { name: 'Still 45' })).toHaveAttribute('loading', 'lazy');
    expect(screen.queryByRole('img', { name: 'Still 69' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show more photos' }));
    expect(screen.getByRole('img', { name: 'Still 69' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Show more photos' })).toBeNull();
});
