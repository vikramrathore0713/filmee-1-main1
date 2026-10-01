import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    fetchTMDB: vi.fn(),
    toggleUserMovie: vi.fn(),
}));

vi.mock('../services/tmdbService', () => ({ fetchTMDB: mocks.fetchTMDB, readTMDBCache: () => undefined, MOVIE_DETAILS_PARAMS: {} }));

vi.mock('../components/AuthProvider', () => ({
    useAuth: () => ({
        user: { id: 'viewer-1', username: 'viewer', displayName: 'Viewer' },
        loading: false,
    }),
}));

vi.mock('../mockDb', () => ({
    TMDB_BACKDROP_BASE: 'https://images.example/backdrop',
    TMDB_IMAGE_BASE: 'https://images.example/poster',
    mockDb: {
        getUserMovieStatus: vi.fn().mockResolvedValue(null),
        getMovieReviews: vi.fn().mockResolvedValue([]),
        getMe: vi.fn().mockResolvedValue({ id: 'viewer-1', username: 'viewer' }),
        getUserReviewForMovie: vi.fn().mockResolvedValue(null),
        toggleUserMovie: mocks.toggleUserMovie,
    },
}));

vi.mock('../components/NetworkProvider', () => ({ showAppConfirm: vi.fn() }));

import MovieDetails from '../pages/MovieDetails';

function renderMovieDetails(path = '/movie/42') {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/movie/:id" element={<MovieDetails />} />
                <Route path="/tv/:id" element={<MovieDetails />} />
            </Routes>
        </MemoryRouter>,
    );
}

function detailsWithDate(date: string, mediaType: 'movie' | 'tv' = 'movie') {
    return {
        id: 42,
        title: mediaType === 'movie' ? 'Future Film' : undefined,
        name: mediaType === 'tv' ? 'Future Series' : undefined,
        release_date: mediaType === 'movie' ? date : undefined,
        first_air_date: mediaType === 'tv' ? date : undefined,
        vote_average: 7,
        overview: 'A story from another time.',
        genres: [],
        credits: { cast: [], crew: [] },
        videos: { results: [] },
        images: { backdrops: [], logos: [], posters: [] },
        recommendations: { results: [] },
    };
}

describe('MovieDetails release action availability', () => {
    beforeEach(() => {
        mocks.fetchTMDB.mockReset();
        mocks.toggleUserMovie.mockReset();
    });

    it('disables Watched and Review, but not Watchlist, for a future movie', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        renderMovieDetails();

        expect(await screen.findByRole('button', { name: 'Watched' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Watchlist' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Lock in a prediction' })).toBeEnabled();
    });

    it('uses first_air_date for future TV titles', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29', 'tv'));
        renderMovieDetails('/tv/42');

        expect(await screen.findByRole('button', { name: 'Watched' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Watchlist' })).toBeEnabled();
    });

    it('keeps Watched and Review enabled for released titles', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        renderMovieDetails();

        expect(await screen.findByRole('button', { name: 'Watched' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Review' })).toBeEnabled();
        expect(screen.queryByRole('button', { name: 'Lock in a prediction' })).not.toBeInTheDocument();
    });
});
