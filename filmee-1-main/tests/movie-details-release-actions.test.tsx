import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    fetchTMDB: vi.fn(),
    getUserMovieStatus: vi.fn(),
    setUserMovieStatus: vi.fn(),
    getMovieInterestState: vi.fn(),
    setMovieInterest: vi.fn(),
    getWeeklyExperienceMovie: vi.fn(),
    subscribeMovieInterests: vi.fn(),
}));

vi.mock('../services/tmdbService', () => ({ fetchTMDB: mocks.fetchTMDB, readTMDBCache: () => undefined, MOVIE_DETAILS_PARAMS: {} }));
vi.mock('../services/movieInterestSubscription', () => ({ subscribeMovieInterests: mocks.subscribeMovieInterests }));
vi.mock('../src/firebase', () => ({ auth: { currentUser: null, authStateReady: async () => {} }, db: {}, firebaseApp: {} }));
vi.mock('../services/experienceService', () => ({ getWeeklyExperienceMovie: mocks.getWeeklyExperienceMovie }));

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
        getUserMovieStatus: mocks.getUserMovieStatus,
        getMovieReviews: vi.fn().mockResolvedValue([]),
        getMe: vi.fn().mockResolvedValue({ id: 'viewer-1', username: 'viewer' }),
        getUserReviewForMovie: vi.fn().mockResolvedValue(null),
        setUserMovieStatus: mocks.setUserMovieStatus,
        getMovieInterestState: mocks.getMovieInterestState,
        setMovieInterest: mocks.setMovieInterest,
    },
}));

vi.mock('../components/NetworkProvider', () => ({ showAppConfirm: vi.fn() }));

import MovieDetails from '../pages/MovieDetails';
import { mockDb } from '../mockDb';
import { RouteVisibility } from '../components/RouteVisibility';
import martyrs from './fixtures/exorcist-martyrs-release.json';

afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll('[data-test-profile-interest-target]').forEach(element => element.remove());
});

function renderMovieDetails(path = '/movie/42', state?: unknown) {
    return render(
        <MemoryRouter initialEntries={[{pathname: path, state}]}>
            <Link to="/movie/99">Another movie</Link>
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
        mocks.setUserMovieStatus.mockReset().mockResolvedValue(undefined);
        mocks.getUserMovieStatus.mockReset().mockResolvedValue(null);
        mocks.getMovieInterestState.mockReset().mockResolvedValue({ interested: false, count: 45 });
        mocks.setMovieInterest.mockReset().mockResolvedValue(undefined);
        mocks.getWeeklyExperienceMovie.mockReset().mockResolvedValue(null);
        mocks.subscribeMovieInterests.mockReset().mockReturnValue(() => {});
    });

    it('keeps movie details usable when checking the existing review fails without an unhandled rejection', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        vi.mocked(mockDb.getUserReviewForMovie).mockRejectedValueOnce(new Error('Review lookup unavailable'));
        renderMovieDetails();

        expect(await screen.findByRole('heading', { name: 'Future Film' })).toBeVisible();
        await waitFor(() => expect(mockDb.getUserReviewForMovie).toHaveBeenCalled());
        expect(screen.getByRole('button', { name: 'Review' })).toBeEnabled();
    });

    it('paints a matching title seed immediately while full details are still pending', () => {
        mocks.fetchTMDB.mockReturnValue(new Promise(() => {}));
        renderMovieDetails('/movie/42', {titleSeed: {id: '42', media_type: 'movie', title: 'Already known film', poster: '/poster.jpg', synopsis: 'The story from the card.', year: 2026, genres: ['Drama']}});
        expect(screen.getByRole('heading', {name: 'Already known film'})).toBeVisible();
        expect(screen.getByText('The story from the card.')).toBeVisible();
        expect(screen.queryByRole('status', {name: 'Loading movie details'})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'Watched'})).toBeDisabled();
        expect(screen.getByRole('button', {name: 'Watchlist'})).toBeDisabled();
        expect(screen.getByRole('button', {name: 'Review'})).toBeDisabled();
        expect(mocks.fetchTMDB).toHaveBeenCalledTimes(1);
    });

    it('retains loaded details and controls during reconnection when the external cache has expired', async () => {
        mocks.fetchTMDB.mockResolvedValueOnce(detailsWithDate('2000-01-01')).mockImplementationOnce(() => new Promise(() => {}));
        renderMovieDetails();
        const title = await screen.findByRole('heading', {name:'Future Film'});
        const watchlist = screen.getByRole('button', {name:'Watchlist'});
        await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
        expect(mocks.fetchTMDB).toHaveBeenCalledTimes(2);
        expect(screen.getByRole('heading', {name:'Future Film'})).toBe(title);
        expect(screen.getByRole('button', {name:'Watchlist'})).toBe(watchlist);
        expect(watchlist).toBeEnabled();
        expect(screen.queryByRole('status', {name:'Loading movie details'})).not.toBeInTheDocument();
        expect(mocks.setUserMovieStatus).not.toHaveBeenCalled();
    });

    it('never reuses a seed for another title or media type', () => {
        mocks.fetchTMDB.mockReturnValue(new Promise(() => {}));
        renderMovieDetails('/tv/42', {titleSeed: {id: '42', media_type: 'movie', title: 'Wrong film', poster: '/poster.jpg'}});
        expect(screen.getByRole('status', {name: 'Loading movie details'})).toBeVisible();
        expect(screen.queryByRole('heading', {name: 'Wrong film'})).not.toBeInTheDocument();
    });

    it('disables Watched and Review, but not Watchlist, for a future movie', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        renderMovieDetails();

        expect(await screen.findByRole('button', { name: 'Watched' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Watchlist' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Lock prediction' })).toBeEnabled();
        expect(screen.getByRole('button', { name: /Mark as interested.*45 people are interested/i })).toBeEnabled();
    });

    it('uses first_air_date for future TV titles', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29', 'tv'));
        renderMovieDetails('/tv/42');

        expect(await screen.findByRole('button', { name: 'Watched' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Watchlist' })).toBeEnabled();
        expect(screen.queryByRole('button', { name: /Mark as interested/i })).not.toBeInTheDocument();
    });

    it('restores all upcoming controls for Martyrs and saves its resolved release year and date', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-10-12T12:00:00Z'));
        mocks.fetchTMDB.mockResolvedValue({ ...detailsWithDate('2026-03-11'), ...martyrs });
        renderMovieDetails('/movie/1297467');
        expect(await screen.findByRole('heading', { name: martyrs.title })).toBeVisible();
        expect(screen.getByRole('button', { name: 'Watched' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Watchlist' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Lock prediction' })).toBeEnabled();
        expect(screen.getByText('2027')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: /Mark as interested/i }));
        await waitFor(() => expect(mocks.setMovieInterest).toHaveBeenCalledWith(expect.objectContaining({
            id: '1297467', year: 2027, release_date: '2027-03-10', releasePending: false,
        }), true));
    });

    it('shows upcoming controls for an undated production title and saves it as date TBA', async () => {
        mocks.fetchTMDB.mockResolvedValue({ ...detailsWithDate(''), status: 'Planned' });
        renderMovieDetails();
        expect(await screen.findByRole('button', { name: 'Watched' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Lock prediction' })).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: /Mark as interested/i }));
        await waitFor(() => expect(mocks.setMovieInterest).toHaveBeenCalledWith(expect.objectContaining({
            release_date: undefined, releasePending: true,
        }), true));
    });

    it('does not mistake an ongoing TV production status for an unaired series', async () => {
        mocks.fetchTMDB.mockResolvedValue({ ...detailsWithDate('2000-01-01', 'tv'), status: 'In Production' });
        renderMovieDetails('/tv/42');
        expect(await screen.findByRole('button', { name: 'Watched' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Review' })).toBeEnabled();
        expect(screen.queryByRole('button', { name: 'Lock prediction' })).not.toBeInTheDocument();
    });

    it('keeps Watched and Review enabled for released titles', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        renderMovieDetails();

        expect(await screen.findByRole('button', { name: 'Watched' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Review' })).toBeEnabled();
        expect(screen.queryByRole('button', { name: 'Lock prediction' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Mark as interested/i })).not.toBeInTheDocument();
    });

    it('optimistically marks a future movie as interested and saves the movie metadata', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        renderMovieDetails();

        const button = await screen.findByRole('button', { name: /Mark as interested.*45 people are interested/i });
        fireEvent.click(button);

        await waitFor(() => expect(mocks.setMovieInterest).toHaveBeenCalledWith(expect.objectContaining({
            id: '42', title: 'Future Film', release_date: '2999-09-29', media_type: 'movie',
        }), true));
        expect(screen.getByRole('button', { name: /Remove interest.*46 people are interested/i })).toHaveAttribute('aria-pressed', 'true');
    });

    function enableTicketGeometry() {
        const target = document.createElement('span');
        target.setAttribute('data-profile-interest-target', '');
        target.setAttribute('data-test-profile-interest-target', '');
        document.body.append(target);
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
            return this === target
                ? { left: 800, top: 700, width: 40, height: 32 } as DOMRect
                : { left: 100, top: 200, width: 200, height: 46 } as DOMRect;
        });
        return target;
    }

    it('pops a ticket after the latest add is confirmed and cancels it immediately on removal', async () => {
        const target = enableTicketGeometry();
        let confirm!: () => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        mocks.setMovieInterest.mockReturnValueOnce(new Promise<void>(resolve => { confirm = resolve; }));
        renderMovieDetails();
        fireEvent.click(await screen.findByRole('button', { name: /Mark as interested.*45 people/i }));
        expect(document.querySelector('[data-interest-burst]')).toBeNull();
        await act(async () => confirm());
        expect(document.querySelector('[data-interest-burst]')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Remove interest/i }));
        expect(document.querySelector('[data-interest-burst]')).toBeNull();
        await screen.findByText('Removed from your interests');
        expect(document.querySelector('[data-interest-burst]')).toBeNull();
        target.remove();
    });

    it('never animates rejected, superseded, or previous-title interest confirmations', async () => {
        const target = enableTicketGeometry();
        let confirmOld!: () => void;
        let rejectRemove!: (error: Error) => void;
        let confirmNext!: () => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        mocks.setMovieInterest
            .mockReturnValueOnce(new Promise<void>(resolve => { confirmOld = resolve; }))
            .mockReturnValueOnce(new Promise<void>((_resolve, reject) => { rejectRemove = reject; }))
            .mockResolvedValueOnce(undefined)
            .mockReturnValueOnce(new Promise<void>(resolve => { confirmNext = resolve; }));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        renderMovieDetails();
        fireEvent.click(await screen.findByRole('button', { name: /Mark as interested.*45 people/i }));
        fireEvent.click(screen.getByRole('button', { name: /Remove interest/i }));
        await act(async () => confirmOld());
        expect(document.querySelector('[data-interest-burst]')).toBeNull();
        await act(async () => rejectRemove(new Error('permission denied')));
        expect(document.querySelector('[data-interest-burst]')).toBeNull();
        // The rejected removal restored the confirmed add; next click removes it.
        fireEvent.click(screen.getByRole('button', { name: /Remove interest/i }));
        await screen.findByText('Removed from your interests');
        fireEvent.click(screen.getByRole('button', { name: /Mark as interested/i }));
        fireEvent.click(screen.getByRole('link', { name: 'Another movie' }));
        await waitFor(() => expect(mocks.getMovieInterestState).toHaveBeenCalledWith('99'));
        await act(async () => confirmNext());
        expect(document.querySelector('[data-interest-burst]')).toBeNull();
        target.remove();
    });

    it('dismisses a ticket when its retained route is hidden and ignores confirmation while hidden', async () => {
        const target = enableTicketGeometry();
        let confirm!: () => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        const view = (visible: boolean) => (
            <RouteVisibility.Provider value={visible}>
                <MemoryRouter initialEntries={['/movie/42']}>
                    <Routes><Route path="/movie/:id" element={<MovieDetails />} /></Routes>
                </MemoryRouter>
            </RouteVisibility.Provider>
        );
        const { rerender } = render(view(true));
        fireEvent.click(await screen.findByRole('button', { name: /Mark as interested.*45 people/i }));
        await waitFor(() => expect(document.querySelector('[data-interest-burst]')).toBeInTheDocument());
        rerender(view(false));
        expect(document.querySelector('[data-interest-burst]')).toBeNull();
        rerender(view(true));
        fireEvent.click(screen.getByRole('button', { name: /Remove interest/i }));
        await screen.findByText('Removed from your interests');
        mocks.setMovieInterest.mockReturnValueOnce(new Promise<void>(resolve => { confirm = resolve; }));
        fireEvent.click(screen.getByRole('button', { name: /Mark as interested/i }));
        rerender(view(false));
        await act(async () => confirm());
        rerender(view(true));
        expect(document.querySelector('[data-interest-burst]')).toBeNull();
        target.remove();
    });

    it('allows immediate add and remove while both server acknowledgements are pending', async () => {
        let resolveAdd!: () => void;
        let resolveRemove!: () => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        mocks.setMovieInterest
            .mockReturnValueOnce(new Promise<void>(resolve => { resolveAdd = resolve; }))
            .mockReturnValueOnce(new Promise<void>(resolve => { resolveRemove = resolve; }));
        renderMovieDetails();

        fireEvent.click(await screen.findByRole('button', { name: /Mark as interested.*45 people/i }));
        const remove = screen.getByRole('button', { name: /Remove interest.*46 people/i });
        expect(remove).toBeEnabled();
        expect(remove).not.toHaveAttribute('aria-busy');
        expect(remove.querySelector('.lucide-loader-circle')).toBeNull();
        fireEvent.click(remove);
        expect(mocks.setMovieInterest.mock.calls.map(call => call[1])).toEqual([true, false]);
        const add = screen.getByRole('button', { name: /Mark as interested.*45 people/i });
        expect(add).toBeEnabled();
        expect(add.querySelector('.lucide-loader-circle')).toBeNull();

        await act(async () => resolveAdd());
        expect(add).toHaveAttribute('aria-pressed', 'false');
        expect(screen.queryByText('Added to your interests')).not.toBeInTheDocument();
        await act(async () => resolveRemove());
        expect(add).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByText('Removed from your interests')).toBeInTheDocument();
    });

    it('does not replace a click with a late initial interest lookup', async () => {
        let resolveLookup!: (state: { interested: boolean; count: number }) => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        mocks.getMovieInterestState.mockReturnValue(new Promise(resolve => { resolveLookup = resolve; }));
        renderMovieDetails();
        fireEvent.click(await screen.findByRole('button', { name: /Mark as interested/i }));
        await act(async () => resolveLookup({ interested: false, count: 0 }));
        expect(screen.getByRole('button', { name: /Remove interest.*1 person/i })).toHaveAttribute('aria-pressed', 'true');
    });

    it('restores the confirmed state and allows retry when a write is rejected', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        mocks.setMovieInterest.mockRejectedValueOnce(new Error('permission denied'));
        const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        renderMovieDetails();
        fireEvent.click(await screen.findByRole('button', { name: /Mark as interested.*45 people/i }));
        await screen.findByText('That interest could not be saved. Please try again.');
        const button = screen.getByRole('button', { name: /Mark as interested.*45 people/i });
        expect(button).toBeEnabled();
        fireEvent.click(button);
        await screen.findByText('Added to your interests');
        expect(screen.getByRole('button', { name: /Remove interest.*46 people/i })).toBeEnabled();
        errorLog.mockRestore();
    });

    it('reflects tracker changes on retained details and keeps receiving live counts after a failed write', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        renderMovieDetails();
        await screen.findByRole('button', { name: /Mark as interested.*45 people/i });
        const deliver = mocks.subscribeMovieInterests.mock.lastCall![2];
        act(() => deliver({ '42': { count: 46, interested: true } }));
        expect(screen.getByRole('button', { name: /Remove interest.*46 people/i })).toBeVisible();
        mocks.setMovieInterest.mockRejectedValueOnce(new Error('denied'));
        fireEvent.click(screen.getByRole('button', { name: /Remove interest/i }));
        await screen.findByText('That interest could not be saved. Please try again.');
        act(() => deliver({ '42': { count: 47, interested: true } }));
        expect(screen.getByRole('button', { name: /Remove interest.*47 people/i })).toBeVisible();
        act(() => deliver({ '42': { count: 46, interested: false } }));
        expect(screen.getByRole('button', { name: /Mark as interested.*46 people/i })).toBeVisible();
        errorLog.mockRestore();
    });

    it('restores an acknowledged add if a following remove is rejected', async () => {
        let resolveAdd!: () => void;
        let rejectRemove!: (error: Error) => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        mocks.setMovieInterest
            .mockReturnValueOnce(new Promise<void>(resolve => { resolveAdd = resolve; }))
            .mockReturnValueOnce(new Promise<void>((_resolve, reject) => { rejectRemove = reject; }));
        const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        renderMovieDetails();
        fireEvent.click(await screen.findByRole('button', { name: /Mark as interested.*45 people/i }));
        fireEvent.click(screen.getByRole('button', { name: /Remove interest/i }));
        await act(async () => resolveAdd());
        await act(async () => rejectRemove(new Error('permission denied')));
        expect(screen.getByRole('button', { name: /Remove interest.*46 people/i })).toBeEnabled();
        errorLog.mockRestore();
    });

    it('ignores old write results after navigating to another movie', async () => {
        let rejectPrevious!: (error: Error) => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2999-09-29'));
        mocks.setMovieInterest.mockReturnValueOnce(new Promise<void>((_resolve, reject) => { rejectPrevious = reject; }));
        const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        renderMovieDetails();
        fireEvent.click(await screen.findByRole('button', { name: /Mark as interested.*45 people/i }));
        fireEvent.click(screen.getByRole('link', { name: 'Another movie' }));
        await waitFor(() => expect(mocks.getMovieInterestState).toHaveBeenCalledWith('99'));
        await act(async () => rejectPrevious(new Error('old movie write failed')));
        expect(screen.getByRole('button', { name: /Mark as interested.*45 people/i })).toBeEnabled();
        expect(screen.queryByText('That interest could not be saved. Please try again.')).not.toBeInTheDocument();
        errorLog.mockRestore();
    });

    it.each(['watched', 'watchlist'] as const)('keeps %s add and removal clickable while confirmation is pending', async requested => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        mocks.setUserMovieStatus.mockReturnValue(new Promise(() => undefined));
        renderMovieDetails();
        const label = requested === 'watched' ? 'Watched' : 'Watchlist';
        const button = await screen.findByRole('button', { name: label });
        fireEvent.click(button);
        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(button).toBeEnabled();
        expect(button).not.toHaveAttribute('aria-busy');
        expect(button.querySelector('.animate-spin')).toBeNull();
        fireEvent.click(button);
        expect(button).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(button);
        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(mocks.setUserMovieStatus.mock.calls.map(call => call[1])).toEqual([requested, null, requested]);
    });

    it.each(['movie', 'tv'] as const)('switches a %s between Watchlist and Watched without disabling either button', async mediaType => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01', mediaType));
        mocks.getUserMovieStatus.mockResolvedValue('watchlist');
        mocks.setUserMovieStatus.mockReturnValue(new Promise(() => undefined));
        renderMovieDetails(`/${mediaType}/42`);
        const watchlist = await screen.findByRole('button', { name: 'Watchlist' });
        expect(watchlist).toHaveAttribute('aria-pressed', 'true');
        const watched = screen.getByRole('button', { name: 'Watched' });
        fireEvent.click(watched);
        expect(watched).toHaveAttribute('aria-pressed', 'true');
        expect(watchlist).toHaveAttribute('aria-pressed', 'false');
        expect(watchlist).toBeEnabled();
        fireEvent.click(watchlist);
        expect(watchlist).toHaveAttribute('aria-pressed', 'true');
        expect(watched).toHaveAttribute('aria-pressed', 'false');
        expect(mocks.setUserMovieStatus.mock.calls.map(call => call[1])).toEqual(['watched', 'watchlist']);
    });

    it('keeps a library click when the initial status lookup returns late', async () => {
        let resolve!: (status: null) => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        mocks.getUserMovieStatus.mockReturnValue(new Promise(r => { resolve = r; }));
        mocks.setUserMovieStatus.mockReturnValue(new Promise(() => undefined));
        renderMovieDetails();
        const watched = await screen.findByRole('button', { name: 'Watched' });
        fireEvent.click(watched);
        await act(async () => resolve(null));
        expect(watched).toHaveAttribute('aria-pressed', 'true');
    });

    it('restores the saved selection on a rejected removal and allows retry', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        mocks.getUserMovieStatus.mockResolvedValue('watchlist');
        mocks.setUserMovieStatus.mockRejectedValueOnce(new Error('permission denied'));
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        renderMovieDetails();
        const watchlist = await screen.findByRole('button', { name: 'Watchlist' });
        fireEvent.click(watchlist);
        await screen.findByText('That change could not be saved. Please try again.');
        expect(watchlist).toHaveAttribute('aria-pressed', 'true');
        expect(watchlist).toBeEnabled();
        fireEvent.click(watchlist);
        await screen.findByText('Removed from your films');
        expect(watchlist).toHaveAttribute('aria-pressed', 'false');
        log.mockRestore();
    });

    it('ignores an older failure and confirmation after a newer library click', async () => {
        let rejectFirst!: (error: Error) => void;
        let resolveSecond!: () => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        mocks.setUserMovieStatus
            .mockReturnValueOnce(new Promise((_resolve, reject) => { rejectFirst = reject; }))
            .mockReturnValueOnce(new Promise<void>(resolve => { resolveSecond = resolve; }));
        renderMovieDetails();
        const watched = await screen.findByRole('button', { name: 'Watched' });
        fireEvent.click(watched);
        fireEvent.click(screen.getByRole('button', { name: 'Watchlist' }));
        await act(async () => rejectFirst(new Error('first save rejected')));
        expect(screen.queryByText('That change could not be saved. Please try again.')).not.toBeInTheDocument();
        await act(async () => resolveSecond());
        expect(screen.getByRole('button', { name: 'Watchlist' })).toHaveAttribute('aria-pressed', 'true');
        expect(watched).toHaveAttribute('aria-pressed', 'false');
    });

    it('ignores library write results after navigating to another movie', async () => {
        let reject!: (error: Error) => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        mocks.setUserMovieStatus.mockReturnValue(new Promise((_resolve, r) => { reject = r; }));
        renderMovieDetails();
        fireEvent.click(await screen.findByRole('button', { name: 'Watched' }));
        fireEvent.click(screen.getByRole('link', { name: 'Another movie' }));
        await waitFor(() => expect(mocks.getUserMovieStatus).toHaveBeenCalledWith('99'));
        await act(async () => reject(new Error('old movie rejected')));
        expect(screen.getByRole('button', { name: 'Watched' })).toHaveAttribute('aria-pressed', 'false');
        expect(screen.queryByText('That change could not be saved. Please try again.')).not.toBeInTheDocument();
    });

    it('shows Experience only for a movie found in the current weekly guide', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        mocks.getWeeklyExperienceMovie.mockResolvedValue({ id: '42' });
        renderMovieDetails();

        expect(await screen.findByRole('button', { name: 'Experience' })).toBeEnabled();
        expect(mocks.getWeeklyExperienceMovie).toHaveBeenCalledWith('42', expect.any(AbortSignal));
    });

    it('hides Experience and leaves three evenly sized actions for an unlisted movie', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        renderMovieDetails();

        const watchlist = await screen.findByRole('button', { name: 'Watchlist' });
        expect(screen.queryByRole('button', { name: 'Experience' })).not.toBeInTheDocument();
        expect(watchlist.parentElement).toHaveClass('grid-cols-3');
    });

    it('never shows movie Experience on a series with the same numeric ID', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01', 'tv'));
        mocks.getWeeklyExperienceMovie.mockResolvedValue({ id: '42' });
        renderMovieDetails('/tv/42');

        await screen.findByRole('button', { name: 'Watchlist' });
        expect(mocks.getWeeklyExperienceMovie).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', { name: 'Experience' })).not.toBeInTheDocument();
    });

    it('does not carry a listed movie action across navigation while the next lookup is pending', async () => {
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        mocks.getWeeklyExperienceMovie.mockResolvedValueOnce({ id: '42' }).mockReturnValueOnce(new Promise(() => undefined));
        renderMovieDetails();

        await screen.findByRole('button', { name: 'Experience' });
        fireEvent.click(screen.getByRole('link', { name: 'Another movie' }));
        await waitFor(() => expect(mocks.getWeeklyExperienceMovie).toHaveBeenCalledTimes(2));
        expect(screen.queryByRole('button', { name: 'Experience' })).not.toBeInTheDocument();
    });

    it('ignores a late listed-movie response after navigating to an unlisted movie', async () => {
        let resolvePrevious!: (movie: { id: string }) => void;
        mocks.fetchTMDB.mockResolvedValue(detailsWithDate('2000-01-01'));
        mocks.getWeeklyExperienceMovie.mockReturnValueOnce(new Promise((resolve) => { resolvePrevious = resolve; })).mockResolvedValueOnce(null);
        renderMovieDetails();

        await screen.findByRole('button', { name: 'Watchlist' });
        fireEvent.click(screen.getByRole('link', { name: 'Another movie' }));
        await waitFor(() => expect(mocks.getWeeklyExperienceMovie).toHaveBeenCalledTimes(2));
        await act(async () => resolvePrevious({ id: '42' }));
        expect(screen.queryByRole('button', { name: 'Experience' })).not.toBeInTheDocument();
    });
});
