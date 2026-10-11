import React, { useRef } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProfilePage from '../pages/Profile';
import { RouteVisibility } from '../components/RouteVisibility';
import { mockDb } from '../mockDb';
import { profilePath } from '../utils/profileNavigation';
import type { User } from '../types';

const { viewer, target, toast } = vi.hoisted(() => ({
    viewer: { id: 'viewer', username: 'viewer', displayName: 'Viewer', email: 'viewer@example.test' },
    target: { id: 'permanent-account', username: 'kaushal23', displayName: 'Kaushal' },
    toast: vi.fn(),
}));
vi.mock('../mockDb', () => ({
    DEFAULT_AVATAR: '/avatar.png', TMDB_IMAGE_BASE: '', TMDB_BACKDROP_BASE: '',
    mockDb: {
        currentUser: viewer,
        getMe: vi.fn(async () => viewer),
        getUser: vi.fn(), getUserByUsername: vi.fn(), isFollowing: async () => false,
        subscribeToUserStats: (_name: string, _id: string, publish: (value: unknown) => void) => {
            publish({ dialogsCount: 0, reviewsCount: 0, watchedCount: 0, watchlistCount: 0, followersCount: 0 });
            return () => {};
        },
        subscribeToUserDialogs: (_id: string, _name: string, publish: (value: unknown[]) => void) => { publish([]); return () => {}; },
        subscribeToUserReviews: (_id: string, publish: (value: unknown[]) => void) => { publish([]); return () => {}; },
        subscribeToUserMovieInterests: (_id: string, publish: (value: unknown[]) => void) => { publish([]); return () => {}; },
        subscribeToFollowers: (_id: string, publish: (...args: unknown[]) => void) => { publish(0, [], true); return () => {}; },
    },
}));
vi.mock('../components/NetworkProvider', () => ({ showAppToast: toast, showAppConfirm: vi.fn() }));
vi.mock('../utils/cineMatch', () => ({ calculateCineMatch: async () => null }));
vi.mock('../components/ProfileSettingsModal', () => ({ ProfileSettingsModal: () => null }));
vi.mock('../components/ComposeDialog', () => ({ ComposeDialog: () => null }));

// Match the app's retained route contract: the old page keeps its route params
// and effects when Home is active, with RouteVisibility marking it inactive.
function RetainedProfileHarness() {
    const location = useLocation();
    const navigate = useNavigate();
    const profileLocation = useRef(location);
    const visible = location.pathname !== '/home';
    if (visible) profileLocation.current = location;
    return <>
        <output aria-label="Current route">{location.pathname}</output>
        <button onClick={() => navigate('/home')}>Return to Home</button>
        <button onClick={() => navigate(-1)}>Browser Back</button>
        {!visible && <h1>Home feed</h1>}
        <div hidden={!visible}><RouteVisibility.Provider value={visible}>
            <Routes location={profileLocation.current}>
                <Route path="/profile/:username" element={<ProfilePage />} />
                <Route path="/user/:userId" element={<ProfilePage />} />
            </Routes>
        </RouteVisibility.Provider></div>
    </>;
}
const renderProfile = (path: string) => render(<MemoryRouter initialEntries={[path]}><RetainedProfileHarness /></MemoryRouter>);

beforeEach(() => {
    vi.mocked(mockDb.getUser).mockReset().mockResolvedValue(target as User);
    vi.mocked(mockDb.getUserByUsername).mockReset().mockResolvedValue(target as User);
    toast.mockClear();
});

describe('renamed profile identity', () => {
    it('loads historical account links by UID, regardless of their stored username', async () => {
        vi.mocked(mockDb.getUser).mockResolvedValue({ ...target, username: 'kaushall' } as User);
        renderProfile(profilePath(target.id, 'kaushal23'));
        expect(await screen.findByText('@kaushall')).toBeVisible();
        expect(mockDb.getUser).toHaveBeenCalledWith(target.id);
        expect(mockDb.getUserByUsername).not.toHaveBeenCalled();
        expect(toast).not.toHaveBeenCalled();
    });

    it('keeps a resolved handle tied to its account when reconnecting after a rename', async () => {
        renderProfile('/profile/kaushal23');
        await screen.findByText('@kaushal23');
        vi.mocked(mockDb.getUserByUsername).mockResolvedValue(null);
        vi.mocked(mockDb.getUser).mockResolvedValue({ ...target, username: 'kaushall' } as User);
        await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
        expect(await screen.findByText('@kaushall')).toBeVisible();
        expect(mockDb.getUserByUsername).toHaveBeenCalledTimes(1);
        expect(mockDb.getUser).toHaveBeenCalledWith(target.id);
        expect(toast).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Current route')).toHaveTextContent('/profile/kaushal23');
    });

    it('returns to the same account by Browser Back after its handle changes on Home', async () => {
        renderProfile('/profile/kaushal23');
        await screen.findByText('@kaushal23');
        fireEvent.click(screen.getByRole('button', { name: 'Return to Home' }));
        await screen.findByRole('heading', { name: 'Home feed' });
        vi.mocked(mockDb.getUserByUsername).mockResolvedValue(null);
        vi.mocked(mockDb.getUser).mockResolvedValue({ ...target, username: 'kaushall' } as User);
        await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
        expect(mockDb.getUser).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Browser Back' }));
        expect(await screen.findByText('@kaushall')).toBeVisible();
        expect(mockDb.getUserByUsername).toHaveBeenCalledTimes(1);
        expect(toast).not.toHaveBeenCalled();
    });

    it.each(['missing', 'failed'] as const)('ignores a %s lookup that finishes after returning to Home', async result => {
        let resolve!: (user: User | null) => void;
        let reject!: (error: Error) => void;
        vi.mocked(mockDb.getUserByUsername).mockImplementation(() => new Promise((done, fail) => { resolve = done; reject = fail; }));
        renderProfile('/profile/kaushal23');
        await waitFor(() => expect(resolve).toBeDefined());
        fireEvent.click(screen.getByRole('button', { name: 'Return to Home' }));
        await screen.findByRole('heading', { name: 'Home feed' });
        await act(async () => { if (result === 'missing') resolve(null); else reject(new Error('offline')); });
        expect(toast).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Current route')).toHaveTextContent('/home');
        expect(screen.queryByText('Profile could not be loaded.')).not.toBeInTheDocument();
    });

    it('does not accept a previous lookup after leaving and returning before it finishes', async () => {
        let completeOld!: (user: User | null) => void;
        vi.mocked(mockDb.getUserByUsername)
            .mockImplementationOnce(() => new Promise(done => { completeOld = done; }))
            .mockResolvedValueOnce({ ...target, username: 'kaushall' } as User);
        renderProfile('/profile/kaushal23');
        await waitFor(() => expect(completeOld).toBeDefined());
        fireEvent.click(screen.getByRole('button', { name: 'Return to Home' }));
        await screen.findByRole('heading', { name: 'Home feed' });
        fireEvent.click(screen.getByRole('button', { name: 'Browser Back' }));
        await screen.findByText('@kaushall');
        await act(async () => completeOld(null));
        expect(screen.getByText('@kaushall')).toBeVisible();
        expect(toast).not.toHaveBeenCalled();
    });

    it('still reports a genuinely missing handle while its route is active', async () => {
        vi.mocked(mockDb.getUserByUsername).mockResolvedValue(null);
        renderProfile('/profile/missing');
        await screen.findByRole('heading', { name: 'Home feed' });
        expect(toast).toHaveBeenCalledWith('We could not find @missing.', 'error');
    });

    it('reports a deleted resolved account without switching to a new owner of its old handle', async () => {
        renderProfile('/profile/kaushal23');
        await screen.findByText('@kaushal23');
        vi.mocked(mockDb.getUser).mockResolvedValue(null);
        vi.mocked(mockDb.getUserByUsername).mockResolvedValue({ ...target, id: 'different-owner' } as User);
        await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
        await screen.findByRole('heading', { name: 'Home feed' });
        expect(toast).toHaveBeenCalledWith('This profile is no longer available.', 'error');
        expect(mockDb.getUserByUsername).toHaveBeenCalledTimes(1);
    });

    it('preserves direct navigation to a current handle without any previous account ID', async () => {
        vi.mocked(mockDb.getUserByUsername).mockResolvedValue({ ...target, username: 'kaushall' } as User);
        renderProfile('/profile/kaushall');
        expect(await screen.findByText('@kaushall')).toBeVisible();
        expect(mockDb.getUserByUsername).toHaveBeenCalledWith('kaushall');
        expect(mockDb.getUser).not.toHaveBeenCalled();
    });
});

it('encodes permanent IDs and retains handle navigation for genuine legacy records', () => {
    expect(profilePath('account/id', 'old-handle')).toBe('/user/account%2Fid');
    expect(profilePath(undefined, 'legacy handle')).toBe('/profile/legacy%20handle');
});
