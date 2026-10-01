import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { HomeNowStage } from '../components/HomeNowStage';
import type { CarouselMovie } from '../components/LiquidCarousel';

const film: CarouselMovie = { id: '1', title: 'A new film', year: 2026, rating: 8.2, poster: '/poster.jpg', releaseDate: '2026-09-01', media_type: 'movie' };
const upcoming: CarouselMovie = { ...film, id: '2', title: 'Coming this week', rating: 9.5, releaseDate: '2026-10-02', isUpcoming: true };

const renderStage = (movies: CarouselMovie[]) => render(<MemoryRouter><HomeNowStage movies={movies} /></MemoryRouter>);

describe('Home trending presentation', () => {
    it('shows percentage scores on both the spotlight and ranked films', () => {
        renderStage([film, { ...film, id: '3', title: 'Another film', rating: 7.8 }]);
        expect(screen.getByText('82%')).toBeVisible();
        expect(screen.getByText('78%')).toBeVisible();
    });

    it('replaces ranked upcoming scores with the status and release date', () => {
        renderStage([film, upcoming]);
        expect(screen.getByText('Upcoming')).toBeVisible();
        expect(screen.getByText('2 Oct 2026')).toHaveAttribute('datetime', '2026-10-02');
        expect(screen.queryByText('95%')).not.toBeInTheDocument();
    });

    it('also supports an upcoming film in the spotlight without misleading watching or rating metadata', () => {
        renderStage([upcoming]);
        expect(screen.getByText('Upcoming')).toBeVisible();
        expect(screen.getByText('2 Oct 2026')).toBeVisible();
        expect(screen.getByText(/Releases/)).toBeVisible();
        expect(screen.queryByText('Trending now')).not.toBeInTheDocument();
        expect(screen.queryByText('95%')).not.toBeInTheDocument();
        expect(screen.queryByText(/People are talking/)).not.toBeInTheDocument();
    });

    it('keeps upcoming posters linked to their real film detail', async () => {
        render(<MemoryRouter><Routes>
            <Route path="/" element={<HomeNowStage movies={[upcoming]} />} />
            <Route path="/movie/2" element={<h1>Film detail</h1>} />
        </Routes></MemoryRouter>);
        await userEvent.click(screen.getByRole('listitem', { name: 'Open Coming this week, ranked number 1, upcoming, releases 2 Oct 2026' }));
        expect(screen.getByRole('heading', { name: 'Film detail' })).toBeVisible();
    });
});
