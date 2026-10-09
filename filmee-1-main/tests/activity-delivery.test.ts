import { afterEach, expect, it, vi } from 'vitest';
import { deliverActivity } from '../utils/activityDelivery';
afterEach(() => vi.useRealTimers());
it('retries transient delivery using the same write without waiting on the composer', async () => {
    vi.useFakeTimers();
    const write = vi.fn().mockRejectedValueOnce({ code: 'unavailable' }).mockResolvedValue(undefined);
    const pending = deliverActivity(write, () => true);
    await vi.advanceTimersByTimeAsync(300); await pending;
    expect(write).toHaveBeenCalledTimes(2);
});
it('does not retry permission errors or send a queued retry as a different account', async () => {
    const denied = vi.fn().mockRejectedValue({ code: 'permission-denied' });
    await expect(deliverActivity(denied, () => true)).rejects.toEqual({ code: 'permission-denied' });
    expect(denied).toHaveBeenCalledOnce();
    vi.useFakeTimers(); let current = true;
    const write = vi.fn().mockRejectedValue({ code: 'unavailable' });
    const pending = deliverActivity(write, () => current);
    current = false; await vi.advanceTimersByTimeAsync(300); await pending;
    expect(write).toHaveBeenCalledOnce();
});
