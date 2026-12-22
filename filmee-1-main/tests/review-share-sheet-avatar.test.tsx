import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Review } from '../types';
import { ReviewShareSheet } from '../components/ReviewShareSheet';

const mocks = vi.hoisted(() => ({ author: vi.fn(), image: vi.fn(), artwork: vi.fn(), event: vi.fn() }));
vi.mock('../utils/performanceMetrics', () => ({ trackReviewImage: mocks.event }));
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
    mocks.event.mockReset(); mocks.author.mockReset(); mocks.image.mockReset(); mocks.artwork.mockReset();
    mocks.image.mockResolvedValue(new Blob(['image'], { type: 'image/png' }));
    mocks.artwork.mockResolvedValue({ square: {}, story: {}, portrait: {}, landscape: {}, landscape43: {} });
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
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save review image' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Save review image' }));
    expect(mocks.image).toHaveBeenCalledTimes(2);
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


it('prevents incomplete downloads and retries generation without requiring another login', async () => {
    mocks.author.mockResolvedValue(review);
    mocks.image.mockRejectedValueOnce(new Error('Movie artwork could not load'));
    render(<ReviewShareSheet isOpen onClose={() => {}} review={review} isSpoilerRevealed />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Movie artwork couldn’t load');
    expect(screen.getByRole('button', { name: 'Save review image' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Artwork unavailable' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save review image' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Save review image' }));
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce());
    expect(mocks.image).toHaveBeenCalledTimes(2);
});

it('keeps save and share unavailable until the selected preview is fully prepared', async () => {
    mocks.author.mockResolvedValue(review);
    let finish!: (blob: Blob) => void;
    mocks.image.mockReturnValueOnce(new Promise<Blob>(resolve => { finish = resolve; }));
    render(<ReviewShareSheet isOpen onClose={() => {}} review={review} isSpoilerRevealed />);
    await waitFor(() => expect(mocks.image).toHaveBeenCalledOnce());
    expect(screen.getByRole('button', { name: 'Save review image' })).toBeDisabled();
    await act(async () => finish(new Blob(['ready'], { type: 'image/png' })));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save review image' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Save review image' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save review image' }));
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce());
    expect(mocks.image).toHaveBeenCalledOnce();
});

it('reuses the prepared 4:3 image and tracks generation separately from a successful download', async () => {
    mocks.author.mockResolvedValue(review);
    render(<ReviewShareSheet isOpen onClose={() => {}} review={review} isSpoilerRevealed />);
    const save = screen.getByRole('button', { name: 'Save review image' });
    await waitFor(() => expect(save).toBeEnabled());
    for (const format of [/^4:3 Landscape/, /^Story/, /^4:3 Landscape/]) {
        fireEvent.click(screen.getByRole('radio', { name: format }));
        await waitFor(() => expect(save).toBeEnabled());
    }
    expect(mocks.event.mock.calls.filter(([, format]) => format === '4:3')).toEqual([['generated', '4:3']]);
    expect(mocks.image).toHaveBeenCalledTimes(3);
    fireEvent.click(save);
    await waitFor(() => expect(mocks.event).toHaveBeenLastCalledWith('downloaded', '4:3'));
});
