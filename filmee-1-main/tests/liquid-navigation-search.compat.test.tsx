import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const navigationMocks = vi.hoisted(() => ({
    authUser: null as { id: string } | null,
    emitScrollToTop: vi.fn(),
    getMe: vi.fn(),
    subscribeToUnreadNotificationCount: vi.fn(),
}));

vi.mock('../components/AuthProvider', async () => {
    const React = await import('react');
    const Context = React.createContext({ user: null as { id: string } | null });
    return {
        useAuth: () => React.useContext(Context),
        AuthProvider: ({ children }: { children: React.ReactNode }) => React.createElement(Context.Provider,
            { value: { user: navigationMocks.authUser } }, children),
    };
});

vi.mock('../mockDb', () => ({
    mockDb: {
        getMe: navigationMocks.getMe,
        subscribeToUnreadNotificationCount: navigationMocks.subscribeToUnreadNotificationCount,
    },
}));

vi.mock('../utils/homeFeedStore', () => ({
    homeFeedStore: { emitScrollToTop: navigationMocks.emitScrollToTop },
}));

import { LiquidNavigation } from '../components/LiquidNavigation';
import { AuthProvider } from '../components/AuthProvider';

function CurrentPath() {
    const location = useLocation();
    const navigate = useNavigate();
    return <><output aria-label="Current path">{location.pathname}</output><output aria-label="Entry key">{location.key}</output><button onClick={() => navigate(-1)}>Back in history</button></>;
}

describe('primary navigation density', () => {
    beforeEach(() => {
        navigationMocks.authUser = null;
        navigationMocks.emitScrollToTop.mockReset();
        navigationMocks.getMe.mockReset();
        navigationMocks.getMe.mockResolvedValue(null);
        navigationMocks.subscribeToUnreadNotificationCount.mockReset();
    });

    it('switches the unread subscription with the account and ignores old callbacks', () => {
        const listeners: Array<(count: number) => void> = [];
        const stops: Array<ReturnType<typeof vi.fn>> = [];
        navigationMocks.subscribeToUnreadNotificationCount.mockImplementation((_id, receive) => {
            const stop = vi.fn(); listeners.push(receive); stops.push(stop); return stop;
        });
        navigationMocks.authUser = { id: 'harry' };
        const tree = () => <MemoryRouter><AuthProvider><LiquidNavigation /></AuthProvider></MemoryRouter>;
        const view = render(tree());
        act(() => listeners[0](3));
        expect(screen.getByRole('button', { name: 'Notifications, 3 unread notifications' })).toBeVisible();
        navigationMocks.authUser = { id: 'raj' }; view.rerender(tree());
        expect(stops[0]).toHaveBeenCalledOnce();
        expect(screen.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
        act(() => { listeners[0](9); listeners[1](1); });
        expect(screen.getByRole('button', { name: 'Notifications, 1 unread notification' })).toBeVisible();
        expect(navigationMocks.subscribeToUnreadNotificationCount.mock.calls.map(call => call[0])).toEqual(['harry', 'raj']);
    });

    it('keeps the persistent bar to the five essential destinations', () => {
        render(
            <MemoryRouter initialEntries={['/home']}>
                <LiquidNavigation />
                <CurrentPath />
            </MemoryRouter>,
        );

        const navigation = screen.getByRole('navigation', { name: 'Primary navigation' });
        const labels = within(navigation)
            .getAllByRole('button')
            .map((button) => button.getAttribute('aria-label'));

        expect(labels).toEqual([
            'Home',
            'Popular',
            'Create',
            'Notifications',
            'Profile',
        ]);
        expect(within(navigation).getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
        expect(within(navigation).queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
        expect(screen.getByLabelText('Current path')).toHaveTextContent('/home');

        fireEvent.click(within(navigation).getByRole('button', { name: 'Create' }));
        expect(screen.getByLabelText('Current path')).toHaveTextContent('/compose');
    });

    it('does not push duplicate history entries when reselecting the current destination', () => {
        render(<MemoryRouter initialEntries={['/home', '/popular']} initialIndex={1}><LiquidNavigation /><CurrentPath /></MemoryRouter>);
        fireEvent.click(screen.getByRole('button', { name: 'Popular' }));
        fireEvent.click(screen.getByRole('button', { name: 'Popular' }));
        fireEvent.click(screen.getByRole('button', { name: 'Back in history' }));
        expect(screen.getByLabelText('Current path')).toHaveTextContent('/home');
    });

    it('uses one history slot for root tabs, retaining legitimate detail Back', () => {
        render(<MemoryRouter initialEntries={['/movie/42', '/home']} initialIndex={1}><LiquidNavigation /><CurrentPath /></MemoryRouter>);
        for (const tab of ['Popular', 'Notifications', 'Profile', 'Home']) fireEvent.click(screen.getByRole('button', { name: tab, exact: true }));
        fireEvent.click(screen.getByRole('button', { name: 'Back in history' }));
        expect(screen.getByLabelText('Current path')).toHaveTextContent('/movie/42');
    });

    it('pushes the Create action so Back returns to its originating tab', () => {
        render(<MemoryRouter initialEntries={['/popular']}><LiquidNavigation /><CurrentPath /></MemoryRouter>);
        fireEvent.click(screen.getByRole('button', { name: 'Create', exact: true }));
        fireEvent.click(screen.getByRole('button', { name: 'Back in history' }));
        expect(screen.getByLabelText('Current path')).toHaveTextContent('/popular');
    });

    it('keeps a public profile as a detail even when the Profile root tab is selected', () => {
        render(<MemoryRouter initialEntries={['/profile/another-member']}><LiquidNavigation /><CurrentPath /></MemoryRouter>);
        fireEvent.click(screen.getByRole('button', { name: 'Profile', exact: true }));
        fireEvent.click(screen.getByRole('button', { name: 'Back in history' }));
        expect(screen.getByLabelText('Current path')).toHaveTextContent('/profile/another-member');
    });

    it.each(['/home', '/'])('treats active Home at %s as a no-op, preserving its history entry and scroll', (path) => {
        render(<MemoryRouter initialEntries={['/popular', path]} initialIndex={1}><LiquidNavigation /><CurrentPath /></MemoryRouter>);
        const key = screen.getByLabelText('Entry key').textContent;
        fireEvent.click(screen.getByRole('button', { name: 'Home' }));
        fireEvent.click(screen.getByRole('button', { name: 'Home' }));
        expect(navigationMocks.emitScrollToTop).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Current path').textContent).toBe(path);
        expect(screen.getByLabelText('Entry key').textContent).toBe(key);
        fireEvent.click(screen.getByRole('button', { name: 'Back in history' }));
        expect(screen.getByLabelText('Current path')).toHaveTextContent('/popular');
    });

    it('highlights Profile on a profile opened by permanent user ID', () => {
        render(<MemoryRouter initialEntries={['/user/member']}><LiquidNavigation /></MemoryRouter>);
        expect(screen.getByRole('button', { name: 'Profile' })).toHaveAttribute('aria-current', 'page');
    });
});
