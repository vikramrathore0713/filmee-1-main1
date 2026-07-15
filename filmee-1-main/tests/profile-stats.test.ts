import { describe, expect, it, vi } from 'vitest';
import {
    countUniqueMovieIds,
    EMPTY_PROFILE_STATS,
    PROFILE_STATS_CACHE_MAX_AGE_MS,
    getProfileStatsCacheKey,
    mergeProfileStats,
    pickConfirmedProfileStats,
    publishFollowerSnapshot,
    readProfileStatsCache,
    resolveDisplayPostCount,
    writeProfileStatsCache,
} from '../utils/profileStats';

const makeStorage = () => {
    const values = new Map<string, string>();
    return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        values,
    };
};

describe('profile statistics', () => {
    it('publishes a server follower count before follower profiles finish hydrating', async () => {
        let resolveFollower!: (value: { id: string }) => void;
        const followerDocument = new Promise<{ id: string }>((resolve) => {
            resolveFollower = resolve;
        });
        const publish = vi.fn();

        const hydration = publishFollowerSnapshot(
            ['follower-1'],
            45,
            () => followerDocument,
            publish,
        );

        expect(publish).toHaveBeenCalledTimes(1);
        expect(publish).toHaveBeenLastCalledWith(45, [], false);

        resolveFollower({ id: 'follower-1' });
        await hydration;

        expect(publish).toHaveBeenCalledTimes(2);
        expect(publish).toHaveBeenLastCalledWith(45, [{ id: 'follower-1' }], true);
    });

    it('counts only distinct, non-empty movie IDs from legacy review data', () => {
        expect(countUniqueMovieIds([
            { movieId: 'movie-1' },
            { movieId: 'movie-1' },
            { movieId: 'movie-2' },
            { movieId: '' },
            { movieId: undefined },
            {},
        ])).toBe(2);
    });

    it('keeps known values when a partial refresh cannot resolve a count', () => {
        expect(mergeProfileStats(
            { ...EMPTY_PROFILE_STATS, followersCount: 8, reviewsCount: 3 },
            { followersCount: null, reviewsCount: 4 },
        )).toEqual({
            ...EMPTY_PROFILE_STATS,
            followersCount: 8,
            reviewsCount: 4,
        });
    });

    it('stores aggregate counts without follower identities and merges partial writes', () => {
        const storage = makeStorage();
        writeProfileStatsCache(storage, 'user/123', { followersCount: 5, reviewsCount: 2 }, 1_000);
        writeProfileStatsCache(storage, 'user/123', { followersCount: null, dialogsCount: 1 }, 2_000);

        expect(readProfileStatsCache(storage, 'user/123', 2_500)).toEqual({
            dialogsCount: 1,
            watchedCount: null,
            watchlistCount: null,
            reviewsCount: 2,
            followersCount: 5,
        });
        expect(storage.values.get(getProfileStatsCacheKey('user/123'))).not.toContain('"followers":');
    });

    it('expires each aggregate from its own last update after partial writes', () => {
        const storage = makeStorage();
        const initialUpdate = 1_000;
        const followerUpdate = initialUpdate + PROFILE_STATS_CACHE_MAX_AGE_MS - 1_000;

        writeProfileStatsCache(storage, 'user/123', {
            followersCount: 5,
            reviewsCount: 2,
        }, initialUpdate);
        writeProfileStatsCache(storage, 'user/123', { followersCount: 6 }, followerUpdate);

        expect(readProfileStatsCache(
            storage,
            'user/123',
            initialUpdate + PROFILE_STATS_CACHE_MAX_AGE_MS + 1,
        )).toEqual({
            ...EMPTY_PROFILE_STATS,
            followersCount: 6,
        });

        const entry = JSON.parse(storage.values.get(getProfileStatsCacheKey('user/123'))!);
        expect(entry.updatedAtByField).toMatchObject({
            followersCount: followerUpdate,
            reviewsCount: initialUpdate,
        });
    });

    it('does not renew cache timestamps for offline fallback values', () => {
        const storage = makeStorage();
        const initialUpdate = 1_000;
        const confirmedUpdate = initialUpdate + PROFILE_STATS_CACHE_MAX_AGE_MS - 1_000;
        const cachedStats = {
            ...EMPTY_PROFILE_STATS,
            dialogsCount: 2,
            reviewsCount: 4,
            followersCount: 6,
        };

        writeProfileStatsCache(storage, 'user/123', cachedStats, initialUpdate);
        writeProfileStatsCache(storage, 'user/123', pickConfirmedProfileStats(cachedStats, {
            dialogsCount: true,
            watchedCount: true,
            watchlistCount: true,
            reviewsCount: true,
            followersCount: false,
        }), confirmedUpdate);

        expect(readProfileStatsCache(
            storage,
            'user/123',
            initialUpdate + PROFILE_STATS_CACHE_MAX_AGE_MS + 1,
        )).toEqual({
            ...EMPTY_PROFILE_STATS,
            followersCount: 6,
        });
    });

    it('reads legacy single-timestamp entries and migrates them without renewing old fields', () => {
        const storage = makeStorage();
        const key = getProfileStatsCacheKey('legacy-user');
        storage.setItem(key, JSON.stringify({
            updatedAt: 1_000,
            stats: { followersCount: 2, reviewsCount: 4 },
        }));

        expect(readProfileStatsCache(storage, 'legacy-user', 1_500)).toEqual({
            ...EMPTY_PROFILE_STATS,
            followersCount: 2,
            reviewsCount: 4,
        });

        writeProfileStatsCache(storage, 'legacy-user', { followersCount: 3 }, 2_000);
        const migrated = JSON.parse(storage.values.get(key)!);
        expect(migrated).not.toHaveProperty('updatedAt');
        expect(migrated.updatedAtByField).toMatchObject({
            followersCount: 2_000,
            reviewsCount: 1_000,
        });
    });

    it('does not turn an empty activity cache into a false zero', () => {
        expect(resolveDisplayPostCount(EMPTY_PROFILE_STATS, 0)).toEqual({
            value: null,
            isLowerBound: false,
        });
        expect(resolveDisplayPostCount(EMPTY_PROFILE_STATS, 2)).toEqual({
            value: 2,
            isLowerBound: true,
        });
    });

    it('never displays fewer posts than are visibly available', () => {
        expect(resolveDisplayPostCount({
            ...EMPTY_PROFILE_STATS,
            dialogsCount: 0,
            reviewsCount: 0,
        }, 1)).toEqual({ value: 1, isLowerBound: true });
    });
});
