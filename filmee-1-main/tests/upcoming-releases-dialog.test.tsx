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
    RELEASE_CALENDAR_LANGUAGES: ['en', 'hi', 'ta', 'te', 'kn', 'ml', 'pa'],
}));
vi.mock('../mockDb', () => ({
    mockDb: { getMovieInterestCounts: getMovieInterestCountsMock },
}));
// MemoryRouter owns only in-memory history. Browser sentinel removal is covered
// by fluid-navigation.spec.ts; keep this unit suite focused on calendar behavior.
vi.mock('../components/ui', async (importOriginal) => {
    const ui = await importOriginal<typeof import('../components/ui')>();
    return {...ui, Modal: (props: React.ComponentProps<typeof ui.Modal>) => <ui.Modal {...props} manageHistory={false} />};
});

const releases: ReleaseCalendarItem[] = [
    {
        id: '101',
        mediaType: 'movie',
        title: 'Future Feature',
        releaseDate: '2026-08-14',
        poster: '/future-feature.jpg',
        rating: 8.4,
        originalLanguage: 'en',
    },
    {
        id: '202',
        mediaType: 'tv',
        title: 'Fresh Premiere',
        releaseDate: '2026-09-03',
        poster: '/fresh-premiere.jpg',
        rating: 7.1,
        originalLanguage: 'te',
    },
];

function LocationProbe() {
    return <output aria-label="Current route">{useLocation().pathname}</output>;
}

function CalendarHarness({onClose}: {onClose: () => void}) {
    const [open, setOpen] = React.useState(true);
    return <><UpcomingReleasesDialog isOpen={open} onClose={() => {onClose(); setOpen(false);}} /><LocationProbe /></>;
}
const renderDialog = (onClose = vi.fn()) => render(
    <MemoryRouter initialEntries={['/']}>
        <CalendarHarness onClose={onClose} />
    </MemoryRouter>,
);

describe('UpcomingReleasesDialog', () => {
    beforeEach(() => {
        vi.stubGlobal('ResizeObserver', class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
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
        await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent('/tv/202'));
    });

    it('offers only loaded languages for each tab and filters without fetching again', async () => {
        const user = userEvent.setup();
        const onClose = vi.fn();
        getUpcomingReleasesMock.mockResolvedValue([
            ...releases,
            { ...releases[0], id: '103', title: 'Another English film' },
            { ...releases[0], id: '104', title: 'Unknown language film', originalLanguage: undefined },
        ]);
        renderDialog(onClose);
        await screen.findByText('Future Feature');

        await user.click(screen.getByRole('button', { name: 'All releases language', exact: true }));
        expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['All languages', 'English', 'Telugu']);
        await user.click(screen.getByRole('menuitem', { name: 'Telugu' }));
        expect(screen.getByText('Fresh Premiere')).toBeInTheDocument();
        expect(screen.queryByText('Future Feature')).not.toBeInTheDocument();
        expect(screen.queryByText('Unknown language film')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Movies language', exact: true }));
        expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['All languages', 'English']);
        await user.click(screen.getByRole('menuitem', { name: 'English' }));
        expect(screen.getByRole('button', { name: 'Movies', exact: true })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('Future Feature')).toBeInTheDocument();
        expect(screen.queryByText('Unknown language film')).not.toBeInTheDocument();
        expect(screen.queryByText('Fresh Premiere')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'New series language', exact: true }));
        expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['All languages', 'Telugu']);
        await user.click(screen.getByRole('menuitem', { name: 'Telugu' }));
        expect(screen.getByText('Fresh Premiere')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'All', exact: true }));
        expect(screen.getByRole('button', { name: 'All releases language: Telugu' })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'All releases language: Telugu' }));
        await user.click(screen.getByRole('menuitem', { name: 'All languages' }));
        expect(screen.queryByText('Unknown language film')).not.toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: /^Open / })).toHaveLength(3);
        expect(getUpcomingReleasesMock).toHaveBeenCalledOnce();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('clears unavailable language choices when the loaded calendar changes', async () => {
        const user = userEvent.setup();
        const onClose = vi.fn();
        const view = renderDialog(onClose);
        await screen.findByText('Future Feature');
        await user.click(screen.getByRole('button', { name: 'All releases language', exact: true }));
        await user.click(screen.getByRole('menuitem', { name: 'Telugu' }));

        view.rerender(<MemoryRouter><UpcomingReleasesDialog isOpen={false} onClose={onClose} /></MemoryRouter>);
        getUpcomingReleasesMock.mockResolvedValue([releases[0]]);
        view.rerender(<MemoryRouter><UpcomingReleasesDialog isOpen onClose={onClose} /></MemoryRouter>);

        expect(await screen.findByText('Future Feature')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'All releases language', exact: true })).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'All releases language', exact: true }));
        expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['All languages', 'English']);
    });

    it('shows a genuine empty state for a filtered calendar', async () => {
        const user = userEvent.setup();
        getUpcomingReleasesMock.mockResolvedValue([releases[0]]);
        renderDialog();

        await screen.findByText('Future Feature');
        await user.click(screen.getByRole('button', { name: 'New series' }));

        expect(screen.getByRole('heading', { name: 'No scheduled releases' })).toBeInTheDocument();
        expect(screen.getByText(/no new series with scheduled dates/i)).toBeInTheDocument();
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
    it('loads the complete 2027 period and restores the default six-month calendar from cache', async () => {
        const user = userEvent.setup();
        const december: ReleaseCalendarItem = { ...releases[0], id: '301', title: 'December Malayalam film', originalLanguage: 'ml', releaseDate: '2027-12-31' };
        getUpcomingReleasesMock.mockImplementation((options: {year?: number}) => Promise.resolve(options.year === 2027 ? [december] : releases));
        renderDialog();
        await screen.findByText('Future Feature');
        expect(screen.getByRole('combobox', { name: 'Calendar period' })).toHaveValue('upcoming');
        await user.selectOptions(screen.getByRole('combobox', { name: 'Calendar period' }), '2027');
        expect(await screen.findByRole('heading', { name: 'December 2027' })).toBeInTheDocument();
        expect(screen.queryByText('Future Feature')).not.toBeInTheDocument();
        expect(getUpcomingReleasesMock).toHaveBeenLastCalledWith(expect.objectContaining({year: 2027, signal: expect.any(AbortSignal)}));
        await user.click(screen.getByRole('button', { name: 'Movies language', exact: true }));
        expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['All languages', 'Malayalam']);
        await user.click(screen.getByRole('menuitem', { name: 'Malayalam' }));
        expect(screen.getByText('December Malayalam film')).toBeInTheDocument();
        await user.selectOptions(screen.getByRole('combobox', { name: 'Calendar period' }), 'upcoming');
        expect(await screen.findByText('Future Feature')).toBeInTheDocument();
        expect(getUpcomingReleasesMock).toHaveBeenCalledTimes(2);
    });

    it('aborts a previous year request and ignores its response after changing periods', async () => {
        const user = userEvent.setup();
        let resolveOld!: (items: ReleaseCalendarItem[]) => void;
        let oldSignal!: AbortSignal;
        getUpcomingReleasesMock.mockImplementation((options: {year?: number; signal: AbortSignal}) => {
            if (options.year === 2027) { oldSignal = options.signal; return new Promise(resolve => {resolveOld = resolve;}); }
            return Promise.resolve(releases);
        });
        renderDialog();
        await screen.findByText('Future Feature');
        await user.selectOptions(screen.getByRole('combobox', { name: 'Calendar period' }), '2027');
        expect(screen.getByRole('status', { name: 'Loading release calendar' })).toBeInTheDocument();
        expect(screen.queryByText('Future Feature')).not.toBeInTheDocument();
        await user.selectOptions(screen.getByRole('combobox', { name: 'Calendar period' }), 'upcoming');
        expect(oldSignal.aborted).toBe(true);
        resolveOld([{ ...releases[0], title: 'Stale December response', releaseDate: '2027-12-31' }]);
        expect(await screen.findByText('Future Feature')).toBeInTheDocument();
        expect(screen.queryByText('Stale December response')).not.toBeInTheDocument();
    });

    it('retains partial releases and retries their selected year', async () => {
        const user = userEvent.setup();
        getUpcomingReleasesMock.mockImplementationOnce((options: {onPartialCoverage: () => void}) => { options.onPartialCoverage(); return Promise.resolve([releases[0]]); });
        renderDialog();
        await screen.findByText('Future Feature');
        expect(screen.getByText('Some releases could not be loaded.')).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByText('Fresh Premiere')).toBeInTheDocument();
        expect(screen.queryByText('Some releases could not be loaded.')).not.toBeInTheDocument();
        expect(getUpcomingReleasesMock).toHaveBeenCalledTimes(2);
    });

    it('renders large calendars in batches and fetches interest counts only for visible movies', async () => {
        const user = userEvent.setup();
        getUpcomingReleasesMock.mockResolvedValue(Array.from({length: 161}, (_, index) => ({...releases[0], id: String(1000 + index), title: `Film ${String(index + 1).padStart(3, "0")}`})));
        renderDialog();
        await screen.findByText('Film 080');
        expect(screen.getAllByRole('button', { name: /^Open / })).toHaveLength(80);
        expect(screen.queryByText('Film 081')).not.toBeInTheDocument();
        await waitFor(() => expect(getMovieInterestCountsMock).toHaveBeenCalledWith(Array.from({length: 80}, (_, index) => String(1000 + index))));
        await user.click(screen.getByRole('button', { name: 'Show more releases' }));
        expect(await screen.findByText('Film 160')).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: /^Open / })).toHaveLength(160);
        await waitFor(() => expect(getMovieInterestCountsMock).toHaveBeenLastCalledWith(Array.from({length: 80}, (_, index) => String(1080 + index))));
        await user.click(screen.getByRole('button', { name: 'Show more releases' }));
        expect(await screen.findByText('Film 161')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Show more releases' })).not.toBeInTheDocument();
        expect(getUpcomingReleasesMock).toHaveBeenCalledOnce();
    });

    it('preserves an expanded calendar when it is closed and reopened', async () => {
        const user = userEvent.setup();
        const onClose = vi.fn();
        getUpcomingReleasesMock.mockResolvedValue(Array.from({length: 161}, (_, index) => ({...releases[0], id: String(1000 + index), title: `Film ${String(index + 1).padStart(3, '0')}`})));
        const view = render(<MemoryRouter><UpcomingReleasesDialog isOpen onClose={onClose} /></MemoryRouter>);
        await screen.findByText('Film 080');
        await user.click(screen.getByRole('button', { name: 'Show more releases' }));
        expect(await screen.findByText('Film 160')).toBeInTheDocument();
        view.rerender(<MemoryRouter><UpcomingReleasesDialog isOpen={false} onClose={onClose} /></MemoryRouter>);
        view.rerender(<MemoryRouter><UpcomingReleasesDialog isOpen onClose={onClose} /></MemoryRouter>);
        expect(await screen.findByText('Film 160')).toBeInTheDocument();
        expect(getUpcomingReleasesMock).toHaveBeenCalledOnce();
    });

});
