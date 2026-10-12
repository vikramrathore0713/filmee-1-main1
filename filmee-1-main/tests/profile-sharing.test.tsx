import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ProfileSettingsModal } from '../components/ProfileSettingsModal';
import { profileShareUrl } from '../utils/profileNavigation';
import type { User } from '../types';

vi.mock('../mockDb', () => ({ mockDb: { isUsernameTaken: vi.fn() } }));
vi.mock('../components/ThemeContext', () => ({
    useTheme: () => ({ theme: 'dark', setTheme: vi.fn() }),
}));
vi.mock('../components/PwaProvider', () => ({
    usePwa: () => ({ installIssue: null, installState: 'installed', requestInstall: vi.fn() }),
}));

function settings(username: string) {
    const user: User = {
        id: 'permanent-account', username, displayName: 'Movie fan',
        email: 'fan@example.test', isProfileSetup: true,
    };
    return <ProfileSettingsModal isOpen user={user} onClose={vi.fn()} onSave={vi.fn()} onDeleteAccount={vi.fn()} />;
}

describe('production profile sharing', () => {
    it.each(['AaoGhumaKLeLu', 'teamfilmee'])('copies and shares the current domain for @%s', async (username) => {
        const user = userEvent.setup();
        const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        render(settings(username));

        await user.click(screen.getByRole('button', { name: 'Copy Link', exact: true }));
        const expected = `https://filmeeweb.com/profile/${username}`;
        expect(writeText).toHaveBeenCalledExactlyOnceWith(expected);
        expect(screen.getByText('Profile link copied.')).toHaveAttribute('role', 'status');

        await user.click(screen.getByRole('button', { name: 'Share on X', exact: true }));
        expect(open).toHaveBeenCalledTimes(1);
        const intent = new URL(String(open.mock.calls[0][0]));
        expect(intent.origin).toBe('https://twitter.com');
        expect(intent.pathname).toBe('/intent/tweet');
        expect(intent.searchParams.get('url')).toBe(expected);
        expect(intent.searchParams.get('text')).toBe('Check out my movie profile on Filmee! 🎬🍿');
        expect(open.mock.calls[0].slice(1)).toEqual(['_blank', 'noopener,noreferrer,width=550,height=420']);
    });

    it('keeps copy failures visible instead of reporting success', async () => {
        const user = userEvent.setup();
        vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Permission denied'));
        render(settings('avery'));
        await user.click(screen.getByRole('button', { name: 'Copy Link', exact: true }));
        expect(await screen.findByRole('alert')).toHaveTextContent('We could not copy the link.');
        expect(screen.queryByText('Profile link copied.')).not.toBeInTheDocument();
    });

    it('prefers the saved handle for every external share, independent of the browser origin', () => {
        expect(window.location.origin).not.toBe('https://filmeeweb.com');
        const beforeRename = profileShareUrl('permanent-account', 'kaushal23');
        expect(beforeRename).toBe('https://filmeeweb.com/profile/kaushal23');
        expect(profileShareUrl('permanent-account', 'kaushall')).toBe('https://filmeeweb.com/profile/kaushall');
        expect(profileShareUrl('account/id', 'avery')).toBe('https://filmeeweb.com/profile/avery');
        expect(profileShareUrl('account/id')).toBe('https://filmeeweb.com/user/account%2Fid');
        expect(profileShareUrl(undefined, 'legacy handle')).toBe('https://filmeeweb.com/profile/legacy%20handle');
    });
});
