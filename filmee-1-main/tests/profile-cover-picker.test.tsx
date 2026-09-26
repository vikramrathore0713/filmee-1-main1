import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileCoverPicker } from '../components/ProfileCoverPicker';

const mocks = vi.hoisted(() => ({
  getUserReviews: vi.fn(),
  getUserMoviesByUserId: vi.fn(),
}));

vi.mock('../mockDb', () => ({ mockDb: mocks }));
vi.mock('../components/ui', () => ({
  Modal: ({ isOpen, children }: { isOpen: boolean; children: React.ReactNode }) => isOpen ? <div>{children}</div> : null,
  Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>,
}));

const review = {
  id: 'r1', movieId: '10', movieTitle: 'Arrival', movieBackdrop: '/arrival.jpg', mediaType: 'movie',
  moviePoster: '', rating: 4, userId: 'u1', userDisplayName: 'A', userUsername: 'a', text: '',
  createdAt: '2026-01-01', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
};

describe('ProfileCoverPicker', () => {
  beforeEach(() => {
    mocks.getUserReviews.mockReset().mockResolvedValue([review]);
    mocks.getUserMoviesByUserId.mockReset().mockResolvedValue([]);
  });

  it('loads all three sources concurrently and saves a selected cover', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<ProfileCoverPicker isOpen userId="u1" onClose={onClose} onSave={onSave} />);

    const candidate = await screen.findByRole('button', { name: /Arrival/ });
    expect(mocks.getUserReviews).toHaveBeenCalledWith('u1');
    expect(mocks.getUserMoviesByUserId).toHaveBeenCalledWith('u1', 'watched');
    expect(mocks.getUserMoviesByUserId).toHaveBeenCalledWith('u1', 'watchlist');
    fireEvent.click(candidate);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ movieId: '10', title: 'Arrival' })));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('removes an existing cover', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ProfileCoverPicker isOpen userId="u1" currentCover={{ imageUrl: '/arrival.jpg', movieId: '10', mediaType: 'movie', title: 'Arrival' }} onClose={() => {}} onSave={onSave} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove cover' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
  });

  it('retains the current cover on load failure and offers retry', async () => {
    mocks.getUserReviews.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([review]);
    render(<ProfileCoverPicker isOpen userId="u1" currentCover={{ imageUrl: '/saved.jpg', movieId: '1', mediaType: 'movie', title: 'Saved' }} onClose={() => {}} onSave={vi.fn()} />);
    expect(await screen.findByText('Your current cover is unchanged.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(await screen.findByRole('button', { name: /Arrival/ })).toBeInTheDocument();
  });
});
