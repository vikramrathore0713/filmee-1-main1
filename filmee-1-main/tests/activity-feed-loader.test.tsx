import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityFeedLoader } from '../components/ActivityFeedLoader';

const observers: Array<{ trigger: () => void; disconnected: boolean }> = [];
beforeEach(() => {
    observers.length = 0;
    vi.stubGlobal('IntersectionObserver', class {
        record: (typeof observers)[number];
        constructor(callback: IntersectionObserverCallback) {
            this.record = { trigger: () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver), disconnected: false };
            observers.push(this.record);
        }
        observe() {}
        disconnect() { this.record.disconnected = true; }
    });
});

describe('automatic activity loading', () => {
    it('loads ahead once per pending request and watches the next boundary', async () => {
        let resolve!: () => void;
        const load = vi.fn(() => new Promise<void>(done => { resolve = done; }));
        const view = render(<ActivityFeedLoader onLoadMore={load} progressKey={20} />);
        const first = observers.at(-1)!;
        act(() => { first.trigger(); first.trigger(); });
        expect(load).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('status')).toHaveTextContent('Loading activity');
        await act(async () => resolve());
        view.rerender(<ActivityFeedLoader onLoadMore={load} progressKey={40} />);
        act(() => { first.trigger(); });
        expect(load).toHaveBeenCalledTimes(1);
        act(() => { observers.at(-1)!.trigger(); });
        expect(load).toHaveBeenCalledTimes(2);
        await act(async () => resolve());
        view.unmount();
        expect(observers.every(observer => observer.disconnected)).toBe(true);
    });

    it('stops automatic retries on failure and lets the member retry', async () => {
        const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
        render(<ActivityFeedLoader onLoadMore={load} progressKey={20} />);
        const observer = observers.at(-1)!;
        act(() => observer.trigger());
        await screen.findByRole('button', { name: 'Retry loading activity' });
        act(() => observer.trigger());
        expect(load).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: 'Retry loading activity' }));
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry loading activity' })).not.toBeInTheDocument());
        expect(load).toHaveBeenCalledTimes(2);
    });

    it('pauses offline requests and resumes observing when connected', async () => {
        const load = vi.fn();
        const view = render(<ActivityFeedLoader onLoadMore={load} progressKey={20} paused />);
        expect(observers).toHaveLength(0);
        expect(screen.getByRole('status')).toHaveTextContent('Reconnect');
        view.rerender(<ActivityFeedLoader onLoadMore={load} progressKey={20} />);
        await act(async () => observers.at(-1)!.trigger());
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('loads again when a short page leaves the next boundary in view', async () => {
        const load = vi.fn();
        render(<ActivityFeedLoader onLoadMore={load} progressKey={20} />);
        await act(async () => observers.at(-1)!.trigger());
        const next = observers.at(-1)!;
        expect(next.disconnected).toBe(false);
        await act(async () => next.trigger());
        expect(load).toHaveBeenCalledTimes(2);
    });

    it('offers a manual fallback in browsers without an observer', async () => {
        vi.stubGlobal('IntersectionObserver', undefined);
        const load = vi.fn();
        render(<ActivityFeedLoader onLoadMore={load} progressKey={20} />);
        await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Load more activity' })));
        expect(load).toHaveBeenCalledTimes(1);
    });
});
