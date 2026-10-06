import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { GlassFeedCard } from '../components/GlassFeedCard';
import { fetchTaggedTitleBackdrop } from '../services/taggedTitleArtwork';

vi.mock('../services/taggedTitleArtwork', () => ({ fetchTaggedTitleBackdrop: vi.fn() }));
vi.mock('../mockDb', () => ({ mockDb: {} }));

const props = {
    variant: 'home' as const, user: { name: 'Film fan', username: 'filmfan', avatar: '/avatar.jpg' },
    content: 'King will be a blockbuster.', timestamp: '1m', stats: { likes: 0, retweets: 0, comments: 0 },
};
const tag = { id: '1145110', title: 'King', tagName: 'king', media_type: 'movie' as const, poster: '/king-poster.jpg' };

describe('Home dialog artwork and identity', () => {
    beforeEach(() => { vi.mocked(fetchTaggedTitleBackdrop).mockReset(); });

    it('uses a saved tag backdrop without another request or claiming the author watched it', () => {
        render(<GlassFeedCard {...props} movieTags={[{ ...tag, backdrop: '/king-landscape.jpg' }]} />, { wrapper: MemoryRouter });
        const art = screen.getByRole('button', { name: 'Open King' });
        expect(art).toHaveAttribute('data-home-artwork', 'backdrop');
        expect(art.querySelector(':scope > img')).toHaveAttribute('src', '/king-landscape.jpg');
        expect(screen.getByText('DIALOG')).toBeInTheDocument();
        expect(screen.queryByText('watched this')).not.toBeInTheDocument();
        expect(fetchTaggedTitleBackdrop).not.toHaveBeenCalled();
    });

    it('keeps watched wording for a review', () => {
        render(<GlassFeedCard {...props} movie={{ title: 'King', poster: tag.poster, year: 2026, rating: 3 }} />, { wrapper: MemoryRouter });
        expect(screen.getByText('watched this')).toBeInTheDocument();
        expect(screen.queryByText('DIALOG')).not.toBeInTheDocument();
    });

    it('keeps the poster fallback when artwork recovery fails', async () => {
        vi.mocked(fetchTaggedTitleBackdrop).mockRejectedValue(new Error('Catalogue offline'));
        render(<GlassFeedCard {...props} movieTags={[tag]} />, { wrapper: MemoryRouter });
        await waitFor(() => expect(fetchTaggedTitleBackdrop).toHaveBeenCalledOnce());
        expect(screen.getByRole('button', { name: 'Open King' })).toHaveAttribute('data-home-artwork', 'poster');
    });

    it('ignores a late recovery response after the tagged movie changes', async () => {
        let finish!: (url: string) => void;
        vi.mocked(fetchTaggedTitleBackdrop).mockReturnValue(new Promise(resolve => { finish = resolve; }));
        const { rerender } = render(<GlassFeedCard {...props} movieTags={[tag]} />, { wrapper: MemoryRouter });
        const signal = vi.mocked(fetchTaggedTitleBackdrop).mock.calls[0][2]!;
        rerender(<GlassFeedCard {...props} movieTags={[{ ...tag, id: '42', title: 'Another film', backdrop: '/new-landscape.jpg' }]} />);
        expect(signal.aborted).toBe(true);
        await act(async () => finish('/old-landscape.jpg'));
        expect(screen.getByRole('button', { name: 'Open Another film' }).querySelector(':scope > img')).toHaveAttribute('src', '/new-landscape.jpg');
    });
});
