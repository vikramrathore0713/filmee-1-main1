import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { HomeNowStage } from '../components/HomeNowStage';
import type { CarouselMovie } from '../components/LiquidCarousel';

const film: CarouselMovie = { id: '1', title: 'A new film', year: 2026, rating: 8.2, poster: '/poster.jpg', releaseDate: '2026-09-01', media_type: 'movie' };
const upcoming: CarouselMovie = { ...film, id: '2', title: 'Coming this week', rating: 9.5, releaseDate: '2026-10-02', isUpcoming: true };

const renderStage = (movies: CarouselMovie[]) => render(<MemoryRouter><HomeNowStage movies={movies} /></MemoryRouter>);

describe('Home trending presentation', () => {
    it('shows community percentage scores on every ranked film', () => {
        renderStage([film, { ...film, id: '3', title: 'Another film', rating: 7.8 }]);
        expect(screen.getByText('82%')).toBeVisible();
        expect(screen.getByText('78%')).toBeVisible();
    });

    it.each(['ready', 'loading', 'error', 'empty'])('does not duplicate the header Experience control while the marquee is %s', (condition) => {
        render(<MemoryRouter><HomeNowStage movies={condition === 'ready' ? [film] : []} isLoading={condition === 'loading'} error={condition === 'error'} /></MemoryRouter>);
        expect(screen.queryByRole('button', { name: /Experience guide/ })).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'FILMEE NOW', exact: true })).toBeVisible();
        expect(screen.queryByText('What the community is watching')).not.toBeInTheDocument();
    });

    it('uses the same cinematic carousel card for every ranked title', () => {
        const view = renderStage([
            film,
            { ...film, id: '3', title: 'Another film', rating: 7.8 },
            { ...film, id: '4', title: 'A third film', rating: 6.9, backdrop: '/unavailable-cover.jpg' },
        ]);
        const cards = screen.getAllByRole('listitem');
        expect(cards).toHaveLength(3);
        expect(cards.every(card => card.classList.contains('home-now-card'))).toBe(true);
        expect(cards.map(card => card.getAttribute('aria-label'))).toEqual([
            'Open A new film, ranked number 1',
            'Open Another film, ranked number 2',
            'Open A third film, ranked number 3',
        ]);
        const cover = () => cards[2].querySelector('.home-now-card-cover-image')!;
        expect(cover()).toHaveAttribute('src', '/unavailable-cover.jpg');
        fireEvent.error(cover());
        expect(cover()).toHaveAttribute('src', '/poster.jpg');
        fireEvent.error(cover());
        expect(cover().tagName).toBe('DIV');
        view.rerender(<MemoryRouter><HomeNowStage movies={[{ ...film, id: '4', backdrop: '/new-cover.jpg' }]} /></MemoryRouter>);
        expect(screen.getByRole('listitem').querySelector('.home-now-card-cover-image')).toHaveAttribute('src', '/new-cover.jpg');
    });

    it('replaces ranked upcoming scores with the status and release date', () => {
        renderStage([film, upcoming]);
        expect(screen.getByText('Upcoming')).toBeVisible();
        expect(screen.getByText('2 Oct 2026')).toHaveAttribute('datetime', '2026-10-02');
        expect(screen.queryByText('95%')).not.toBeInTheDocument();
        const upcomingCard = screen.getByRole('listitem', { name: /Open Coming this week/ });
        expect(upcomingCard.querySelector('.home-now-card-cover-image')).toHaveAttribute('src', '/poster.jpg');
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
