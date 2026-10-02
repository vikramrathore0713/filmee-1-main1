import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UpcomingReleasesDialog } from '../components/UpcomingReleasesDialog';
import type { ReleaseCalendarItem } from '../services/releaseCalendarService';

const { getUpcomingReleasesMock, getMovieInterestCountsMock } = vi.hoisted(() => ({
    getUpcomingReleasesMock: vi.fn(),
    getMovieInterestCountsMock: vi.fn(),
}));

vi.mock('../services/releaseCalendarService', () => ({
    getUpcomingReleases: getUpcomingReleasesMock,
}));
vi.mock('../mockDb', () => ({
    mockDb: { getMovieInterestCounts: getMovieInterestCountsMock },
}));

const releases: ReleaseCalendarItem[] = [
    {
        id: '101',
        mediaType: 'movie',
        title: 'Future Feature',
        releaseDate: '2026-08-14',
        poster: '/future-feature.jpg',
        rating: 8.4,
    },
    {
        id: '202',
        mediaType: 'tv',
        title: 'Fresh Premiere',
        releaseDate: '2026-09-03',
        poster: '/fresh-premiere.jpg',
        rating: 7.1,
    },
];

function LocationProbe() {
    return <output aria-label="Current route">{useLocation().pathname}</output>;
}

const renderDialog = (onClose = vi.fn()) => render(
    <MemoryRouter initialEntries={['/']}>
        <UpcomingReleasesDialog isOpen onClose={onClose} />
        <LocationProbe />
    </MemoryRouter>,
);

describe('UpcomingReleasesDialog', () => {
    beforeEach(() => {
        getUpcomingReleasesMock.mockReset();
        getUpcomingReleasesMock.mockResolvedValue(releases);
        getMovieInterestCountsMock.mockReset().mockResolvedValue({ '101': 45 });
    });

    it('groups confirmed releases by month and formats scores as percentages', async () => {
        renderDialog();

        expect(await screen.findByRole('heading', { name: 'August 2026' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'September 2026' })).toBeInTheDocument();
        expect(screen.getByText('84%')).toHaveAccessibleName('84 percent score');
        expect(screen.queryByText(/tmdb/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/no reviews/i)).not.toBeInTheDocument();
        expect(await screen.findByText('45 Interested')).toBeInTheDocument();
        expect(getMovieInterestCountsMock).toHaveBeenCalledWith(['101']);
    });

    it('filters movies and new-series premieres without implying returning seasons', async () => {
        const user = userEvent.setup();
        renderDialog();

        await screen.findByText('Future Feature');
        await user.click(screen.getByRole('button', { name: 'New series' }));

        expect(screen.queryByText('Future Feature')).not.toBeInTheDocument();
        expect(screen.getByText('Fresh Premiere')).toBeInTheDocument();
        expect(screen.getByText('New series', { selector: 'span' })).toBeInTheDocument();
        expect(screen.queryByText(/season/i)).not.toBeInTheDocument();
    });

    it('navigates to the exact media route and closes the calendar', async () => {
        const user = userEvent.setup();
        const onClose = vi.fn();
        renderDialog(onClose);

        await user.click(await screen.findByRole('button', { name: /Open Fresh Premiere/i }));

        expect(onClose).toHaveBeenCalledOnce();
        expect(screen.getByLabelText('Current route')).toHaveTextContent('/tv/202');
    });

    it('shows a genuine empty state for a filtered calendar', async () => {
        const user = userEvent.setup();
        getUpcomingReleasesMock.mockResolvedValue([releases[0]]);
        renderDialog();

        await screen.findByText('Future Feature');
        await user.click(screen.getByRole('button', { name: 'New series' }));

        expect(screen.getByRole('heading', { name: 'No confirmed releases' })).toBeInTheDocument();
        expect(screen.getByText(/no new series with confirmed dates/i)).toBeInTheDocument();
    });

    it('offers a retry after the calendar request fails', async () => {
        const user = userEvent.setup();
        getUpcomingReleasesMock
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(releases);
        renderDialog();

        expect(await screen.findByRole('heading', { name: 'Calendar unavailable' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Try again' }));

        await waitFor(() => expect(getUpcomingReleasesMock).toHaveBeenCalledTimes(2));
        expect(await screen.findByText('Future Feature')).toBeInTheDocument();
    });
});
