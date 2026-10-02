import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Movie } from '../types';

const mocks = vi.hoisted(() => ({ fetchTMDB: vi.fn(), getStatus: vi.fn(), setStatus: vi.fn() }));
vi.mock('../services/tmdbService', () => ({ fetchTMDB: mocks.fetchTMDB }));
vi.mock('../mockDb', () => ({
    TMDB_IMAGE_BASE: '/images/',
    mockDb: { currentUser: { id: 'viewer' }, getUserMovieStatus: mocks.getStatus, setUserMovieStatus: mocks.setStatus },
}));
vi.mock('../components/ui', () => ({
    Modal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    ModalContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Badge: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
    Button: ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => <button onClick={onClick}>{children}</button>,
}));
import { MovieDetailsModal } from '../components/MovieDetailsModal';
const movie: Movie = { id: '42', title: 'Saved Film', year: 2000, poster: '/poster.png' };

describe('movie modal library actions', () => {
    beforeEach(() => {
        mocks.fetchTMDB.mockReset().mockResolvedValue({ title: 'Saved Film' });
        mocks.getStatus.mockReset().mockResolvedValue(null);
        mocks.setStatus.mockReset().mockResolvedValue(undefined);
    });

    it('adds, removes and switches immediately while the save is pending', async () => {
        mocks.setStatus.mockReturnValue(new Promise(() => undefined));
        render(<MovieDetailsModal isOpen movie={movie} onClose={() => {}} />);
        fireEvent.click(await screen.findByRole('button', { name: 'Add to Watchlist' }));
        fireEvent.click(screen.getByRole('button', { name: 'In Watchlist' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add to Watchlist' }));
        fireEvent.click(screen.getByRole('button', { name: 'Mark as Watched' }));
        expect(screen.getByRole('button', { name: 'Watched' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Add to Watchlist' })).toBeEnabled();
        expect(mocks.setStatus.mock.calls.map(call => call[1])).toEqual(['watchlist', null, 'watchlist', 'watched']);
    });

    it('shows a rejected removal and restores the saved status', async () => {
        mocks.getStatus.mockResolvedValue('watchlist');
        mocks.setStatus.mockRejectedValueOnce(new Error('permission denied'));
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        render(<MovieDetailsModal isOpen movie={movie} onClose={() => {}} />);
        fireEvent.click(await screen.findByRole('button', { name: 'In Watchlist' }));
        expect(await screen.findByRole('status')).toHaveTextContent('That change could not be saved. Please try again.');
        expect(screen.getByRole('button', { name: 'In Watchlist' })).toBeEnabled();
        log.mockRestore();
    });

    it('does not let an old detail response change the movie being saved', async () => {
        let resolveOld!: (data: { title: string }) => void;
        mocks.fetchTMDB.mockReturnValueOnce(new Promise(r => { resolveOld = r; })).mockResolvedValueOnce({ title: 'New Film' });
        const view = render(<MovieDetailsModal isOpen movie={movie} onClose={() => {}} />);
        view.rerender(<MovieDetailsModal isOpen movie={{ ...movie, id: '99', title: 'New Film' }} onClose={() => {}} />);
        await screen.findByRole('heading', { name: 'New Film' });
        await act(async () => resolveOld({ title: 'Old Film' }));
        expect(screen.queryByRole('heading', { name: 'Old Film' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Add to Watchlist' }));
        await waitFor(() => expect(mocks.setStatus).toHaveBeenCalledWith(expect.objectContaining({ id: '99', title: 'New Film' }), 'watchlist'));
    });
});
