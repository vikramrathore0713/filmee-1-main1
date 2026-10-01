import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InfiniteFeedFooter } from '../components/InfiniteFeedFooter';

let callback: IntersectionObserverCallback;
let disconnect: ReturnType<typeof vi.fn>;

function intersect(value: boolean) {
    act(() => callback([{ isIntersecting: value } as IntersectionObserverEntry], {} as IntersectionObserver));
}

describe('Infinite feed footer', () => {
    beforeEach(() => {
        disconnect = vi.fn();
        vi.stubGlobal('IntersectionObserver', class {
            observe = vi.fn();
            disconnect = disconnect;
            constructor(onIntersect: IntersectionObserverCallback) { callback = onIntersect; }
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('loads near the end, waits for the pending page, and disconnects on unmount', () => {
        const onLoad = vi.fn();
        const props = { hasMore: true, loading: false, error: false, itemCount: 20, onLoad };
        const view = render(<InfiniteFeedFooter {...props} />);
        expect(onLoad).not.toHaveBeenCalled();
        intersect(true);
        expect(onLoad).toHaveBeenCalledOnce();
        view.rerender(<InfiniteFeedFooter {...props} loading />);
        expect(screen.getByRole('status', { name: 'Loading older activity' })).toBeVisible();
        expect(onLoad).toHaveBeenCalledOnce();
        view.rerender(<InfiniteFeedFooter {...props} hasMore={false} itemCount={21} />);
        expect(screen.getByText('You’ve reached the first post.')).toBeVisible();
        expect(onLoad).toHaveBeenCalledOnce();
        view.unmount();
        expect(disconnect).toHaveBeenCalled();
    });

    it('does not keep downloading when appended posts move the footer below the prefetch range', () => {
        const onLoad = vi.fn();
        const props = { hasMore: true, loading: false, error: false, itemCount: 20, onLoad };
        const view = render(<InfiniteFeedFooter {...props} />);
        intersect(true);
        expect(onLoad).toHaveBeenCalledOnce();
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 10000, bottom: 10080 } as DOMRect);
        view.rerender(<InfiniteFeedFooter {...props} itemCount={40} />);
        expect(onLoad).toHaveBeenCalledOnce();
    });

    it('falls back to scroll events when IntersectionObserver is unavailable', () => {
        vi.stubGlobal('IntersectionObserver', undefined);
        let top = 10000;
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top, bottom: top + 80 } as DOMRect));
        const onLoad = vi.fn();
        render(<InfiniteFeedFooter hasMore loading={false} error={false} itemCount={20} onLoad={onLoad} />);
        expect(onLoad).not.toHaveBeenCalled();
        top = 1000;
        fireEvent.scroll(window);
        expect(onLoad).toHaveBeenCalledOnce();
    });
});
