import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Review } from '../types';
import { ReviewShareSheet } from '../components/ReviewShareSheet';

const mocks = vi.hoisted(() => ({ author: vi.fn(), image: vi.fn(), artwork: vi.fn() }));
vi.mock('../services/reviewShareAuthor', () => ({ resolveReviewShareAuthor: mocks.author }));
vi.mock('../utils/reviewShareCard', async importOriginal => ({
    ...await importOriginal<typeof import('../utils/reviewShareCard')>(),
    createReviewShareImage: mocks.image,
    getReviewShareArtworkSources: mocks.artwork,
    getAutomaticReviewShareFormat: async () => 'square',
}));
vi.mock('../components/ui', () => ({
    Modal: ({ isOpen, children }: any) => isOpen ? <div>{children}</div> : null,
    ModalContent: ({ children }: any) => <div>{children}</div>,
    Button: ({ children, variant, size, ...props }: any) => <button {...props}>{children}</button>,
}));

const review = { id: 'old', movieId: 'film', userId: 'author', userUsername: 'zemo', userDisplayName: 'ZeMo', movieTitle: 'Other Mommy', text: 'My review', userAvatar: '/old.jpg' } as Review;
beforeEach(() => {
    mocks.author.mockReset(); mocks.image.mockReset(); mocks.artwork.mockReset();
    mocks.image.mockResolvedValue(new Blob(['image'], { type: 'image/png' }));
    mocks.artwork.mockResolvedValue({ square: {}, story: {}, portrait: {}, landscape: {} });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

it('waits for the current author photo and uses it for preview, format changes and download', async () => {
    let finish!: (review: Review) => void;
    mocks.author.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<ReviewShareSheet isOpen onClose={() => {}} review={review} isSpoilerRevealed />);
    expect(screen.getByRole('button', { name: 'Save review image' })).toBeDisabled();
    expect(mocks.image).not.toHaveBeenCalled();
    const resolved = { ...review, userAvatar: 'data:image/jpeg;base64,YQ==' };
    await act(async () => finish(resolved));
    await waitFor(() => expect(mocks.image).toHaveBeenCalledWith(expect.objectContaining({ review: resolved })));
    fireEvent.click(screen.getByRole('radio', { name: /Story/ }));
    await waitFor(() => expect(mocks.image).toHaveBeenLastCalledWith(expect.objectContaining({ review: resolved, format: 'story' })));
    fireEvent.click(screen.getByRole('button', { name: 'Save review image' }));
    await waitFor(() => expect(mocks.image).toHaveBeenCalledTimes(3));
    expect(mocks.image.mock.calls.every(([options]) => options.review.userAvatar === resolved.userAvatar)).toBe(true);
    expect(mocks.author).toHaveBeenCalledTimes(1);
});

it('ignores an earlier author lookup after switching reviews', async () => {
    let finish!: (review: Review) => void;
    mocks.author.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const next = { ...review, id: 'other', userId: 'other-author', userUsername: 'other', userAvatar: '/other.jpg' };
    mocks.author.mockResolvedValue(next);
    const { rerender } = render(<ReviewShareSheet isOpen onClose={() => {}} review={review} isSpoilerRevealed />);
    rerender(<ReviewShareSheet isOpen onClose={() => {}} review={next} isSpoilerRevealed />);
    await waitFor(() => expect(mocks.image).toHaveBeenCalledWith(expect.objectContaining({ review: next })));
    await act(async () => finish({ ...review, userAvatar: '/wrong-author.jpg' }));
    expect(mocks.image.mock.calls.every(([options]) => options.review.userId === 'other-author')).toBe(true);
});
