import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const navigationMocks = vi.hoisted(() => ({
    emitScrollToTop: vi.fn(),
    getMe: vi.fn(),
    subscribeToUnreadNotificationCount: vi.fn(),
}));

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

function CurrentPath() {
    const location = useLocation();
    return <output aria-label="Current path">{location.pathname}</output>;
}

describe('primary navigation density', () => {
    beforeEach(() => {
        navigationMocks.emitScrollToTop.mockReset();
        navigationMocks.getMe.mockReset();
        navigationMocks.getMe.mockResolvedValue(null);
        navigationMocks.subscribeToUnreadNotificationCount.mockReset();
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
});
