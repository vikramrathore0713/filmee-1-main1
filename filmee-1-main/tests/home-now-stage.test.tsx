import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { HomeNowStage } from '../components/HomeNowStage';
import type { CarouselMovie } from '../components/LiquidCarousel';

const film: CarouselMovie = { id: '1', title: 'A new film', year: 2026, rating: 8.2, poster: '/poster.jpg', releaseDate: '2026-09-01', media_type: 'movie' };
const upcoming: CarouselMovie = { ...film, id: '2', title: 'Coming this week', rating: 9.5, releaseDate: '2026-10-02', isUpcoming: true };

// jsdom has no carousel geometry; real layout/gesture coverage lives in browser tests.
vi.mock('../hooks/useTrendingCarousel', () => ({ useTrendingCarousel: () => ({
    viewportRef: () => {}, activeIndex: 0, autoplayRunning: false, bindings: {},
}) }));

const renderStage = (movies: CarouselMovie[]) => render(<MemoryRouter><HomeNowStage movies={movies} /></MemoryRouter>);

describe('Home trending presentation', () => {
    it('restores one active film-strip slide and lets readers browse all ten trends', () => {
        renderStage(Array.from({ length: 10 }, (_, index) => ({ ...film, id: String(index + 1), title: `Film ${index + 1}` })));
        const carousel = screen.getByRole('region', { name: 'Trending movies' });
        expect(carousel).toHaveAttribute('aria-roledescription', 'carousel');
        expect(screen.getAllByRole('button', { name: /^Open / })).toHaveLength(1);
        expect(within(screen.getByRole('button', { name: 'Open Film 1' })).getByText('1/10')).toBeVisible();
        expect(carousel.querySelectorAll('.filmstrip-slide')).toHaveLength(10);
        expect(carousel.querySelectorAll('.filmstrip-slide')[9]).toHaveAttribute('aria-label', 'Open Film 10');
    });

    it('keeps released-film year, percentage score and real review activity', () => {
        renderStage([{ ...film, filmeeReviewCount: 2 }]);
        const slide = screen.getByRole('button', { name: 'Open A new film' });
        expect(within(slide).getByText('Trending')).toBeVisible();
        expect(within(slide).getByText('2026')).toBeVisible();
        expect(within(slide).getByLabelText('Viewer score 82 percent')).toHaveTextContent('82%');
        expect(within(slide).getByText('2 Filmee reviews')).toBeVisible();
    });

    it.each(['ready', 'loading', 'error', 'empty'])('keeps the label inside the strip without duplicating header controls when %s', condition => {
        render(<MemoryRouter><HomeNowStage movies={condition === 'ready' ? [film] : []} isLoading={condition === 'loading'} error={condition === 'error'} /></MemoryRouter>);
        expect(screen.queryByRole('button', { name: /Experience guide/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'FILMEE NOW', exact: true })).not.toBeInTheDocument();
        expect(screen.queryByText('What the community is watching')).not.toBeInTheDocument();
    });

    it('retains upcoming release dates and interest without showing an unreleased score', () => {
        renderStage([{ ...upcoming, interestCount: 1000 }]);
        const slide = screen.getByRole('button', { name: 'Open Coming this week' });
        expect(within(slide).getByText('Upcoming')).toBeVisible();
        expect(slide.querySelector('time')).toHaveAttribute('datetime', '2026-10-02');
        expect(slide.querySelector('time')).toHaveTextContent(/Oct/);
        expect(within(slide).getByText(/Releases/)).toBeVisible();
        expect(within(slide).getByText('Interested')).toBeVisible();
        expect(slide).toHaveTextContent('1,000');
        expect(screen.queryByText('95%')).not.toBeInTheDocument();
    });

    it.each(['movie', 'tv'])('keeps posters linked to the real %s detail', async kind => {
        render(<MemoryRouter><Routes>
            <Route path="/" element={<HomeNowStage movies={[{ ...upcoming, media_type: kind }]} />} />
            <Route path={`/${kind}/2`} element={<h1>Film detail</h1>} />
        </Routes></MemoryRouter>);
        await userEvent.click(screen.getByRole('button', { name: 'Open Coming this week' }));
        expect(screen.getByRole('heading', { name: 'Film detail' })).toBeVisible();
    });

    it('shows loading and allows retrying unavailable trends', () => {
        const retry = vi.fn();
        const view = render(<MemoryRouter><HomeNowStage movies={[]} isLoading /></MemoryRouter>);
        expect(screen.getByRole('status', { name: 'Loading trending movies' })).toBeVisible();
        view.rerender(<MemoryRouter><HomeNowStage movies={[]} error onRetry={retry} /></MemoryRouter>);
        expect(screen.getByRole('alert')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(retry).toHaveBeenCalledOnce();
    });
});
