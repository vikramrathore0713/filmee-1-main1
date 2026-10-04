import { act, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { RouteVisibility } from '../components/RouteVisibility';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';

function Page({ refresh }: { refresh: () => void | (() => void) }) {
    useNetworkRevalidation(refresh);
    return <input aria-label="Unfinished draft" defaultValue="Keep this draft" />;
}

it('refreshes the current page with the latest callback while keeping its existing DOM and draft', () => {
    const first = vi.fn();
    const latest = vi.fn();
    const view = render(<Page refresh={first} />);
    const input = view.getByRole('textbox');
    view.rerender(<Page refresh={latest} />);
    act(() => window.dispatchEvent(new Event('filmee:network-restored')));
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledOnce();
    expect(view.getByRole('textbox')).toBe(input);
    expect(input).toHaveValue('Keep this draft');
});

it('coalesces reconnects for a hidden cached page and refreshes it when shown', () => {
    const refresh = vi.fn();
    const view = render(<RouteVisibility.Provider value={false}><Page refresh={refresh} /></RouteVisibility.Provider>);
    act(() => {
        window.dispatchEvent(new Event('filmee:network-restored'));
        window.dispatchEvent(new Event('filmee:network-restored'));
    });
    expect(refresh).not.toHaveBeenCalled();
    view.rerender(<RouteVisibility.Provider value={true}><Page refresh={refresh} /></RouteVisibility.Provider>);
    expect(refresh).toHaveBeenCalledOnce();
    view.rerender(<RouteVisibility.Provider value={false}><Page refresh={refresh} /></RouteVisibility.Provider>);
    view.rerender(<RouteVisibility.Provider value={true}><Page refresh={refresh} /></RouteVisibility.Provider>);
    expect(refresh).toHaveBeenCalledOnce();
});

it('cancels an older refresh on another reconnect and removes its listener on account unmount', () => {
    const stopFirst = vi.fn(), stopSecond = vi.fn();
    const refresh = vi.fn().mockReturnValueOnce(stopFirst).mockReturnValueOnce(stopSecond);
    const view = render(<Page refresh={refresh} />);
    act(() => window.dispatchEvent(new Event('filmee:network-restored')));
    act(() => window.dispatchEvent(new Event('filmee:network-restored')));
    expect(stopFirst).toHaveBeenCalledOnce();
    view.unmount();
    expect(stopSecond).toHaveBeenCalledOnce();
    act(() => window.dispatchEvent(new Event('filmee:network-restored')));
    expect(refresh).toHaveBeenCalledTimes(2);
});
