import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileShareSheet } from '../components/ProfileShareSheet';
import { createProfileShareImage } from '../utils/profileShareCard';
import type { ProfileCardData } from '../shared/profileShareCard';

vi.mock('../utils/profileShareCard', () => ({ createProfileShareImage: vi.fn() }));
const data: ProfileCardData = { username: 'avery', displayName: 'Avery Stone', posts: 40, watched: 34, followers: 51, interests: [] };
const renderSheet = (value = data) => <ProfileShareSheet isOpen onClose={vi.fn()} data={value}/>;
beforeEach(() => {
    vi.mocked(createProfileShareImage).mockReset().mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:profile-card'), revokeObjectURL: vi.fn() }));
    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn().mockResolvedValue(undefined) });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: vi.fn(() => true) });
});

describe('profile image sharing', () => {
    it('prepares the PNG before the tap and sends the file and username URL together like reviews', async () => {
        const user = userEvent.setup();
        render(renderSheet());
        await waitFor(() => expect(screen.getByRole('button', { name: 'Share image' })).toBeEnabled());
        await user.click(screen.getByRole('button', { name: 'Share image' }));
        const share = vi.mocked(navigator.share).mock.calls[0][0]!;
        expect(share.url).toBe('https://filmeeweb.com/profile/avery');
        expect(share.files).toHaveLength(1);
        expect(share.files![0]).toMatchObject({ name: 'filmee-avery-profile.png', type: 'image/png' });
        expect(createProfileShareImage).toHaveBeenCalledOnce();
        expect(await screen.findByRole('status')).toHaveTextContent('sent to the share sheet');
    });

    it('ignores cancelled native sharing and keeps the prepared image available', async () => {
        const user = userEvent.setup();
        vi.mocked(navigator.share).mockRejectedValue(new DOMException('Cancelled', 'AbortError'));
        render(renderSheet());
        await waitFor(() => expect(screen.getByRole('button', { name: 'Share image' })).toBeEnabled());
        await user.click(screen.getByRole('button', { name: 'Share image' }));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Share image' })).toBeEnabled();
    });

    it('downloads an image when file sharing is unsupported', async () => {
        const user = userEvent.setup();
        vi.mocked(navigator.canShare).mockReturnValue(false);
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        render(renderSheet());
        await waitFor(() => expect(screen.getByRole('button', { name: 'Share image' })).toBeEnabled());
        await user.click(screen.getByRole('button', { name: 'Share image' }));
        expect(navigator.share).not.toHaveBeenCalled();
        expect(click).toHaveBeenCalledOnce();
        expect(screen.getByRole('status')).toHaveTextContent('downloaded');
    });

    it('cannot share an old identity while a new card is being prepared', async () => {
        const user = userEvent.setup();
        const { rerender } = render(renderSheet());
        await waitFor(() => expect(screen.getByRole('button', { name: 'Share image' })).toBeEnabled());
        vi.mocked(createProfileShareImage).mockReturnValue(new Promise(() => {}));
        rerender(renderSheet({ ...data, username: 'renamed' }));
        expect(screen.getByRole('button', { name: 'Share image' })).toBeDisabled();
        await user.click(screen.getByRole('button', { name: 'Share image' }));
        expect(navigator.share).not.toHaveBeenCalled();
    });

    it('keeps copy-link available when image preparation fails', async () => {
        const user = userEvent.setup();
        vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
        vi.mocked(createProfileShareImage).mockRejectedValue(new Error('Canvas unavailable'));
        render(renderSheet());
        await screen.findByRole('alert');
        await user.click(screen.getByRole('button', { name: 'Copy link', exact: true }));
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith('https://filmeeweb.com/profile/avery');
        expect(screen.getByRole('status')).toHaveTextContent('copied');
    });
});
