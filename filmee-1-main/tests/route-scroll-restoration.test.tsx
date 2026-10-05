import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouteScrollRestoration } from '../components/RouteScrollRestoration';
import { Modal, ModalContent } from '../components/ui';

let position = 0;
let maximum = 4000;
let scopeSequence = 0;
let resizeCallback: (() => void) | undefined;
const disposeRouters: Array<() => void> = [];

function Shell({ scope }: { scope: string }) {
    const [open, setOpen] = useState(false);
    return <>
        <RouteScrollRestoration scope={scope} />
        <div id="main-content"><Outlet /></div>
        <button onClick={() => setOpen(true)}>Share review</button>
        <Modal isOpen={open} onClose={() => setOpen(false)} manageHistory={false}>
            <ModalContent onClose={() => setOpen(false)}>Review image</ModalContent>
        </Modal>
    </>;
}

function setup() {
    const router = createMemoryRouter([{
        element: <Shell scope={`scroll-test-${++scopeSequence}`} />,
        children: [
            { path: '/home', element: <p>Community feed</p> },
            { path: '/popular', element: <p>Popular films</p> },
            { path: '/profile', element: <p>Profile</p> },
        ],
    }], { initialEntries: ['/home'] });
    // MemoryRouter does not update the browser entry. Mirror BrowserRouter so
    // deferred modal restoration can detect real navigation away from a page.
    const syncHistory = (state: typeof router.state) => window.history.replaceState(
        { key: state.location.key }, '', `${state.location.pathname}${state.location.search}${state.location.hash}`,
    );
    syncHistory(router.state);
    const unsubscribe = router.subscribe(syncHistory);
    disposeRouters.push(() => { unsubscribe(); router.dispose(); });
    render(<RouterProvider router={router} />);
    return router;
}

function userScroll(top: number) {
    fireEvent.wheel(window);
    position = top;
    fireEvent.scroll(window);
}

beforeEach(() => {
    position = 0;
    maximum = 4000;
    resizeCallback = undefined;
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => position });
    vi.mocked(window.scrollTo).mockImplementation((options: ScrollToOptions | number) => {
        position = Math.min(typeof options === 'number' ? options : options.top ?? 0, maximum);
    });
    vi.stubGlobal('ResizeObserver', class {
        constructor(callback: () => void) { resizeCallback = callback; }
        observe() {}
        disconnect() {}
    });
});

afterEach(() => { disposeRouters.splice(0).forEach(dispose => dispose()); });

describe('navigation scroll memory', () => {
    it('does not rewind a mounted page on same-URL push, replace, or legacy duplicate Back/Forward', async () => {
        const router = setup();
        await act(() => router.navigate('/home'));
        userScroll(2000);
        vi.mocked(window.scrollTo).mockClear();
        await act(() => router.navigate(-1));
        expect(position).toBe(2000);
        expect(window.scrollTo).not.toHaveBeenCalled();
        await act(() => router.navigate(1));
        await act(() => router.navigate('/home', { replace: true, state: { consumed: true } }));
        await act(() => router.navigate('/home'));
        expect(position).toBe(2000);
        expect(window.scrollTo).not.toHaveBeenCalled();
        await act(() => router.navigate('/popular'));
        await act(() => router.navigate('/home'));
        expect(position).toBe(2000);
    });

    it('still restores a genuinely different query URL on the same path', async () => {
        const router = setup();
        userScroll(1400);
        await act(() => router.navigate('/home?filter=following'));
        expect(position).toBe(0);
        userScroll(650);
        await act(() => router.navigate(-1));
        expect(position).toBe(1400);
    });

    it('keeps the tenth-post position when a fixed-body share dialog closes', async () => {
        const router = setup();
        userScroll(1840);
        fireEvent.click(screen.getByRole('button', { name: 'Share review' }));
        expect(document.body.style.top).toBe('-1840px');
        // iOS reports zero while the page is fixed. That is not user scrolling.
        userScroll(0);
        fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
        expect(position).toBe(1840);
        await act(() => router.navigate('/popular'));
        expect(position).toBe(0);
        await act(() => router.navigate('/home'));
        expect(position).toBe(1840);
    });

    it('restores primary-navigation pages and individual Back/Forward entries', async () => {
        const router = setup();
        userScroll(900);
        await act(() => router.navigate('/popular'));
        expect(position).toBe(0);
        userScroll(600);
        await act(() => router.navigate('/home'));
        expect(position).toBe(900);
        userScroll(1200);
        await act(() => router.navigate(-1));
        expect(position).toBe(600);
        await act(() => router.navigate(-1));
        expect(position).toBe(900);
        await act(() => router.navigate(1));
        expect(position).toBe(600);
        await act(() => router.navigate(1));
        expect(position).toBe(1200);
    });

    it('waits for asynchronous content rather than saving the clamped placeholder position', async () => {
        const router = setup();
        userScroll(2200);
        await act(() => router.navigate('/popular'));
        maximum = 100;
        await act(() => router.navigate('/home'));
        expect(position).toBe(100);
        fireEvent.scroll(window);
        maximum = 4000;
        resizeCallback?.();
        await vi.waitFor(() => expect(position).toBe(2200));
        await act(() => router.navigate('/profile'));
        await act(() => router.navigate('/home'));
        expect(position).toBe(2200);
    });

    it('lets a user scroll while delayed content is loading', async () => {
        const router = setup();
        userScroll(1800);
        await act(() => router.navigate('/popular'));
        maximum = 200;
        await act(() => router.navigate('/home'));
        fireEvent.wheel(window);
        userScroll(80);
        maximum = 4000;
        resizeCallback?.();
        await act(() => router.navigate('/popular'));
        await act(() => router.navigate('/home'));
        expect(position).toBe(80);
    });
});
