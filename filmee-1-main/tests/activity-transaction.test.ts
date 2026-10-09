import { describe, expect, it, vi } from 'vitest';
import { commitActivity } from '../shared/activityTransaction';

describe('reaction contention recovery', () => {
    it('retries a stale reaction only after a server read proves concurrent changes', async () => {
        const conflict = { code: 'permission-denied' };
        const commit = vi.fn().mockRejectedValueOnce(conflict).mockResolvedValue({ likedBy: ['other', 'viewer'], likes: 2 });
        const changed = vi.fn().mockResolvedValue(true);
        expect(await commitActivity(commit, changed)).toEqual({ likedBy: ['other', 'viewer'], likes: 2 });
        expect(commit).toHaveBeenCalledTimes(2); expect(changed).toHaveBeenCalledOnce();
    });
    it('preserves an actual permission failure and bounds repeated contention', async () => {
        const conflict = { code: 'permission-denied' };
        const commit = vi.fn().mockRejectedValue(conflict);
        await expect(commitActivity(commit, async () => false)).rejects.toBe(conflict);
        expect(commit).toHaveBeenCalledOnce(); commit.mockClear();
        await expect(commitActivity(commit, async () => true)).rejects.toBe(conflict);
        expect(commit).toHaveBeenCalledTimes(3);
    });
    it('does not reinterpret non-permission failures as contention', async () => {
        const failure = { code: 'invalid-argument' }; const changed = vi.fn();
        await expect(commitActivity(async () => { throw failure; }, changed)).rejects.toBe(failure);
        expect(changed).not.toHaveBeenCalled();
    });
});
