import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeWithSessionRecovery } from '../utils/sessionSubscription';

describe('foreground live subscription recovery', () => {
    let cleanup: (() => void) | undefined;
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); });

    it('coalesces resume events, ignores old callbacks, and removes all listeners on cleanup', () => {
        const connections: Array<{ next: (value: number) => void; stop: ReturnType<typeof vi.fn> }> = [];
        const receive = vi.fn();
        const subscribe = vi.fn((next: (value: number) => void) => {
            const stop = vi.fn(); connections.push({ next, stop }); next(connections.length); return stop;
        });
        cleanup = subscribeWithSessionRecovery(subscribe, receive, vi.fn());
        window.dispatchEvent(new Event('online'));
        window.dispatchEvent(new Event('pageshow'));
        document.dispatchEvent(new Event('visibilitychange'));
        vi.advanceTimersByTime(0);
        expect(subscribe).toHaveBeenCalledTimes(2);
        expect(connections[0].stop).toHaveBeenCalledOnce();
        connections[0].next(99);
        expect(receive.mock.calls.map(call => call[0])).toEqual([1, 2]);
        cleanup();
        connections[1].next(100);
        window.dispatchEvent(new Event('online'));
        vi.advanceTimersByTime(0);
        expect(subscribe).toHaveBeenCalledTimes(2);
        expect(receive).toHaveBeenCalledTimes(2);
    });

    it('reattaches after a transient failure and a later foreground return without losing existing data', () => {
        let failure!: (error: Error) => void;
        const receive = vi.fn(); const fail = vi.fn();
        const subscribe = vi.fn((next: (value: number) => void, error: (failure: Error) => void) => {
            failure = error; next(3); return vi.fn();
        });
        cleanup = subscribeWithSessionRecovery(subscribe, receive, fail);
        failure(Object.assign(new Error('Interrupted'), { code: 'unavailable' }));
        vi.advanceTimersByTime(300);
        expect(subscribe).toHaveBeenCalledTimes(2);
        expect(fail).not.toHaveBeenCalled();
        failure(Object.assign(new Error('Denied'), { code: 'permission-denied' }));
        expect(fail).toHaveBeenCalledOnce();
        document.dispatchEvent(new Event('visibilitychange'));
        vi.advanceTimersByTime(0);
        expect(subscribe).toHaveBeenCalledTimes(3);
        expect(receive).toHaveBeenLastCalledWith(3);
    });
});
