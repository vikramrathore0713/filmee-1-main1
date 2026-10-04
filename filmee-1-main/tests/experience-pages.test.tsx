import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Experience from '../pages/Experience';
import MovieExperience from '../pages/MovieExperience';

const { getWeeklyCatalogMock, getWeeklyMovieMock } = vi.hoisted(() => ({
    getWeeklyCatalogMock: vi.fn(),
    getWeeklyMovieMock: vi.fn(),
}));

vi.mock('../services/experienceService', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../services/experienceService')>()),
    getWeeklyExperienceCatalog: getWeeklyCatalogMock,
    getWeeklyExperienceMovie: getWeeklyMovieMock,
}));

const weeklyMovie = {
    id: '1395215',
    title: 'Sigma',
    theatricalWeekStart: '2026-10-02',
    presentationData: {
        resolution: '4K',
        aspectRatio: 'Scope',
        audioFormats: ['Dolby 5.1', 'Dolby 7.1', 'Dolby 7.1 Atmos'],
        language: 'Tamil',
        subtitles: 'English',
        runtime: 'P1 1h 09m 04s • P2 1h 17m 53s',
        source: { name: 'Verified source', verifiedAt: '2026-10-02' },
    },
    recommendation: { label: 'Dolby Atmos', instruction: 'Look for “Dolby Atmos” when choosing a showing.' },
    dcpSummary: '4K • Scope • Dolby 7.1 Atmos',
};

function renderMovieExperience(id = '1395215') {
    return render(
        <MemoryRouter initialEntries={[`/movie/${id}/experience`]}>
            <Routes><Route path="/movie/:id/experience" element={<MovieExperience />} /></Routes>
        </MemoryRouter>,
    );
}

describe('Experience pages', () => {
    beforeEach(() => {
        getWeeklyCatalogMock.mockReset();
        getWeeklyMovieMock.mockReset();
    });

    it('shows an honest weekly pending state without inventing recommendations', async () => {
        getWeeklyCatalogMock.mockResolvedValue({ weekStart: '2026-10-02', weekEnd: '2026-10-08', movies: [] });
        render(<MemoryRouter><Experience /></MemoryRouter>);

        expect(await screen.findByRole('heading', { name: 'Presentation details coming soon' })).toBeInTheDocument();
        expect(screen.getByText('OCT 2 — OCT 8')).toBeInTheDocument();
        expect(screen.queryByText(/Best Experiences Right Now/i)).not.toBeInTheDocument();
    });

    it('keeps the loaded weekly guide visible while a reconnect request is pending', async () => {
        getWeeklyCatalogMock.mockResolvedValueOnce({weekStart:'2026-10-02', weekEnd:'2026-10-08', movies:[weeklyMovie]})
            .mockImplementationOnce(() => new Promise(() => {}));
        render(<MemoryRouter><Experience /></MemoryRouter>);
        const card = await screen.findByRole('button', {name:'View presentation details for Sigma'});
        await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
        await waitFor(() => expect(getWeeklyCatalogMock).toHaveBeenCalledTimes(2));
        expect(screen.getByRole('button', {name:'View presentation details for Sigma'})).toBe(card);
        expect(screen.queryByLabelText("Loading this week's presentation guide")).not.toBeInTheDocument();
    });

    it('keeps loaded movie presentation details through a reconnect failure', async () => {
        getWeeklyMovieMock.mockResolvedValueOnce(weeklyMovie).mockRejectedValueOnce(new Error('offline'));
        renderMovieExperience();
        const title = await screen.findByRole('heading', {name:'Sigma'});
        await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
        await waitFor(() => expect(getWeeklyMovieMock).toHaveBeenCalledTimes(2));
        expect(screen.getByRole('heading', {name:'Sigma'})).toBe(title);
        expect(screen.queryByLabelText('Loading theatrical experience')).not.toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('renders compact booking guidance and opens complete verified details', async () => {
        getWeeklyCatalogMock.mockResolvedValue({
            weekStart: '2026-10-02',
            weekEnd: '2026-10-08',
            movies: [weeklyMovie],
        });
        render(<MemoryRouter><Experience /></MemoryRouter>);

        const card = await screen.findByRole('button', { name: 'View presentation details for Sigma' });
        expect(screen.getByText('4K • Scope • Dolby 7.1 Atmos')).toBeInTheDocument();
        fireEvent.click(card);
        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText('Dolby 5.1 / Dolby 7.1 / Dolby 7.1 Atmos')).toBeInTheDocument();
        expect(screen.getByText('Tamil')).toBeInTheDocument();
        expect(screen.queryByText(/Dolby Cinema/i)).not.toBeInTheDocument();
    });

    it('shows an honest unavailable state on a movie without verified presentation data', async () => {
        getWeeklyMovieMock.mockResolvedValue(null);
        renderMovieExperience('7');

        expect(await screen.findByRole('heading', { name: 'Presentation details unavailable' })).toBeInTheDocument();
        expect(screen.getByText(/will not guess/i)).toBeInTheDocument();
    });

    it('renders the same full weekly technical record on the movie Experience route', async () => {
        getWeeklyMovieMock.mockResolvedValue(weeklyMovie);
        renderMovieExperience();

        expect(await screen.findByRole('heading', { name: 'Sigma' })).toBeInTheDocument();
        expect(getWeeklyMovieMock).toHaveBeenCalledWith('1395215', expect.any(AbortSignal));
        for (const value of ['4K', 'Scope', 'Dolby 5.1 / Dolby 7.1 / Dolby 7.1 Atmos', 'Tamil', 'English', 'P1 1h 09m 04s • P2 1h 17m 53s']) {
            expect(screen.getByText(value)).toBeInTheDocument();
        }
        expect(screen.getByText('Verified 2026-10-02 · Verified source')).toBeInTheDocument();
        expect(screen.getByText('Dolby Atmos')).toBeInTheDocument();
        expect(screen.queryByText('Presentation details unavailable')).not.toBeInTheDocument();
    });

    it('retries a failed movie Experience load without reloading the app', async () => {
        getWeeklyMovieMock.mockRejectedValueOnce(new Error('Network unavailable')).mockResolvedValueOnce(weeklyMovie);
        renderMovieExperience();

        expect(await screen.findByRole('alert')).toHaveTextContent('Experience details are unavailable');
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(await screen.findByRole('heading', { name: 'Sigma' })).toBeInTheDocument();
        expect(getWeeklyMovieMock).toHaveBeenCalledTimes(2);
    });

    it('shows a failed weekly request as an error and Retry loads the catalog', async () => {
        getWeeklyCatalogMock.mockRejectedValueOnce(new Error('Snapshot unavailable')).mockResolvedValueOnce({
            weekStart: '2026-10-02', weekEnd: '2026-10-08', movies: [weeklyMovie],
        });
        render(<MemoryRouter><Experience /></MemoryRouter>);

        expect(await screen.findByRole('alert')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(await screen.findByRole('button', { name: 'View presentation details for Sigma' })).toBeInTheDocument();
        expect(getWeeklyCatalogMock).toHaveBeenCalledTimes(2);
    });
});
