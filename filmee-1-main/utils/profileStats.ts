export const PROFILE_STAT_KEYS = [
    'dialogsCount',
    'watchedCount',
    'watchlistCount',
    'reviewsCount',
    'followersCount',
] as const;

export type ProfileStatKey = typeof PROFILE_STAT_KEYS[number];
export type ProfileStats = Record<ProfileStatKey, number | null>;

export const EMPTY_PROFILE_STATS: ProfileStats = {
    dialogsCount: null,
    watchedCount: null,
    watchlistCount: null,
    reviewsCount: null,
    followersCount: null,
};

const PROFILE_STATS_CACHE_PREFIX = 'filmee:profile-stats:v1:';
export const PROFILE_STATS_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

interface ProfileStatsCacheEntry {
    /** Legacy v1 entries used one timestamp for every aggregate. */
    updatedAt?: unknown;
    /** New entries keep freshness independent so partial writes cannot renew other fields. */
    updatedAtByField?: unknown;
    stats?: unknown;
}

interface ProfileStatsCacheState {
    stats: ProfileStats;
    updatedAtByField: Partial<Record<ProfileStatKey, number>>;
}

export interface ProfileStatsStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

const normalizeCount = (value: unknown): number | null => {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
    const count = Number(value);
    return Number.isFinite(count) && count >= 0 ? Math.floor(count) : null;
};

export const normalizeProfileStats = (value: unknown): ProfileStats => {
    const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    return Object.fromEntries(
        PROFILE_STAT_KEYS.map((key) => [key, normalizeCount(source[key])]),
    ) as ProfileStats;
};

/** Keep a last-known value when a refresh could only resolve some aggregates. */
export const mergeProfileStats = (current: ProfileStats, incoming: Partial<ProfileStats>): ProfileStats => (
    Object.fromEntries(PROFILE_STAT_KEYS.map((key) => [
        key,
        normalizeCount(incoming[key]) ?? current[key],
    ])) as ProfileStats
);

export interface ProfileCountSnapshot {
    docs: ReadonlyArray<{ id: string; data(): Record<string, unknown> }>;
    metadata: { fromCache: boolean; hasPendingWrites: boolean };
}

export interface ProfileCountSources {
    dialogsById?: ProfileCountSnapshot | null;
    dialogsByUsername?: ProfileCountSnapshot | null;
    watched?: ProfileCountSnapshot | null;
    reviews?: ProfileCountSnapshot | null;
    watchlist?: ProfileCountSnapshot | null;
}

/** Resolve independent snapshots without letting a slow list delay another total. */
export function resolveProfileCountSources(
    sources: ProfileCountSources,
    userId: string,
    username: string,
    cached: ProfileStats,
) {
    const confirmed = (snapshot?: ProfileCountSnapshot | null) => Boolean(snapshot
        && !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites);
    const dialogs = new Set<string>();
    [...(sources.dialogsById?.docs ?? []), ...(sources.dialogsByUsername?.docs ?? [])].forEach(item => {
        const data = item.data();
        if (!data.isRetweet && (data.userId === userId || (!data.userId && data.username === username))) {
            dialogs.add(item.id);
        }
    });
    const reviews = sources.reviews?.docs.filter(item => !item.data().isRetweet) ?? [];
    const watched = new Set(sources.watched?.docs.map(item => item.data().movieId).filter(Boolean));
    reviews.forEach(item => { if (item.data().movieId) watched.add(item.data().movieId); });
    const watchlist = new Set(sources.watchlist?.docs.map(item => item.data().movieId).filter(Boolean));
    const partialByField: Record<ProfileStatKey, boolean> = {
        dialogsCount: !confirmed(sources.dialogsById) || !confirmed(sources.dialogsByUsername),
        reviewsCount: !confirmed(sources.reviews),
        watchedCount: !confirmed(sources.watched) || !confirmed(sources.reviews),
        watchlistCount: !confirmed(sources.watchlist),
        followersCount: true,
    };
    const counts = { dialogsCount: dialogs.size, reviewsCount: reviews.length,
        watchedCount: watched.size, watchlistCount: watchlist.size };
    const stats = { ...cached };
    for (const key of Object.keys(counts) as Array<keyof typeof counts>) {
        stats[key] = partialByField[key]
            ? counts[key] > 0 || cached[key] !== null ? Math.max(counts[key], cached[key] ?? 0) : null
            : counts[key];
    }
    return { stats, partialByField };
}

/** Count distinct, usable movie IDs without treating missing legacy fields as an item. */
export const countUniqueMovieIds = (
    items: ReadonlyArray<{ movieId?: unknown }>,
): number => new Set(
    items
        .map((item) => item.movieId)
        .filter((movieId): movieId is string => typeof movieId === 'string' && movieId.length > 0),
).size;

export type FollowerSnapshotPublisher<T> = (
    followersCount: number | null,
    followers: T[],
    followerProfilesHydrated: boolean,
) => void;

/**
 * Deliver a follower aggregate synchronously, then hydrate profile identities.
 * This keeps the visible count independent from N user-document round trips.
 */
export const publishFollowerSnapshot = async <T>(
    followerIds: readonly string[],
    followersCount: number | null,
    loadFollower: (userId: string) => Promise<T | null>,
    publish: FollowerSnapshotPublisher<T>,
    isCurrent: () => boolean = () => true,
): Promise<void> => {
    if (!isCurrent()) return;
    if (followerIds.length === 0) {
        publish(followersCount, [], true);
        return;
    }

    publish(followersCount, [], false);
    const results = await Promise.allSettled(followerIds.map(loadFollower));
    if (!isCurrent()) return;

    const followers = results.flatMap((result) => (
        result.status === 'fulfilled' && result.value !== null ? [result.value] : []
    ));
    publish(followersCount, followers, true);
};

/**
 * Only server-confirmed aggregates may refresh persistent cache timestamps.
 * Partial results can still be displayed for the current session, but writing
 * them back would allow an offline fallback to remain "fresh" indefinitely.
 */
export const pickConfirmedProfileStats = (
    stats: ProfileStats,
    isPartialByField: Record<ProfileStatKey, boolean>,
): Partial<ProfileStats> => Object.fromEntries(
    PROFILE_STAT_KEYS
        .filter((key) => !isPartialByField[key] && stats[key] !== null)
        .map((key) => [key, stats[key]]),
) as Partial<ProfileStats>;

export const getProfileStatsCacheKey = (userId: string): string => (
    `${PROFILE_STATS_CACHE_PREFIX}${encodeURIComponent(userId)}`
);

const emptyProfileStatsCacheState = (): ProfileStatsCacheState => ({
    stats: { ...EMPTY_PROFILE_STATS },
    updatedAtByField: {},
});

const isFreshCacheTimestamp = (updatedAt: unknown, now: number): updatedAt is number => (
    typeof updatedAt === 'number'
    && Number.isFinite(updatedAt)
    && now >= updatedAt
    && now - updatedAt <= PROFILE_STATS_CACHE_MAX_AGE_MS
);

const readProfileStatsCacheState = (
    storage: Pick<ProfileStatsStorage, 'getItem'> | null,
    userId: string,
    now: number,
): ProfileStatsCacheState => {
    if (!storage || !userId) return emptyProfileStatsCacheState();

    try {
        const rawEntry = storage.getItem(getProfileStatsCacheKey(userId));
        if (!rawEntry) return emptyProfileStatsCacheState();

        const parsed = JSON.parse(rawEntry) as unknown;
        if (!parsed || typeof parsed !== 'object') return emptyProfileStatsCacheState();

        const entry = parsed as ProfileStatsCacheEntry;
        const normalizedStats = normalizeProfileStats(entry.stats);
        const perFieldTimestamps = entry.updatedAtByField && typeof entry.updatedAtByField === 'object'
            ? entry.updatedAtByField as Partial<Record<ProfileStatKey, unknown>>
            : null;
        const state = emptyProfileStatsCacheState();

        PROFILE_STAT_KEYS.forEach((key) => {
            const hasPerFieldTimestamp = perFieldTimestamps !== null
                && Object.prototype.hasOwnProperty.call(perFieldTimestamps, key);
            const updatedAt = hasPerFieldTimestamp
                ? perFieldTimestamps[key]
                : entry.updatedAt;

            if (normalizedStats[key] !== null && isFreshCacheTimestamp(updatedAt, now)) {
                state.stats[key] = normalizedStats[key];
                state.updatedAtByField[key] = updatedAt;
            }
        });

        return state;
    } catch {
        return emptyProfileStatsCacheState();
    }
};

export const readProfileStatsCache = (
    storage: Pick<ProfileStatsStorage, 'getItem'> | null,
    userId: string,
    now = Date.now(),
): ProfileStats => readProfileStatsCacheState(storage, userId, now).stats;

/**
 * Cache only anonymous aggregate counts. Partial refreshes merge into the
 * previous entry so a temporary offline miss cannot replace a known count.
 */
export const writeProfileStatsCache = (
    storage: ProfileStatsStorage | null,
    userId: string,
    incoming: Partial<ProfileStats>,
    now = Date.now(),
): ProfileStats => {
    const current = readProfileStatsCacheState(storage, userId, now);
    const stats = { ...current.stats };
    const updatedAtByField = { ...current.updatedAtByField };

    PROFILE_STAT_KEYS.forEach((key) => {
        const count = normalizeCount(incoming[key]);
        if (count === null) return;
        stats[key] = count;
        updatedAtByField[key] = now;
    });

    if (!storage || !userId || PROFILE_STAT_KEYS.every((key) => stats[key] === null)) return stats;

    try {
        storage.setItem(getProfileStatsCacheKey(userId), JSON.stringify({
            updatedAtByField,
            stats,
        }));
    } catch {
        // Storage can be unavailable in private browsing; the live values still work.
    }
    return stats;
};

export interface DisplayPostCount {
    value: number | null;
    isLowerBound: boolean;
}

/** Prefer complete aggregates, but never display less than visible original activity. */
export const resolveDisplayPostCount = (
    stats: ProfileStats,
    visibleOriginalActivityCount: number,
): DisplayPostCount => {
    const hasCompleteAggregate = stats.dialogsCount !== null && stats.reviewsCount !== null;
    if (hasCompleteAggregate) {
        const aggregateCount = stats.dialogsCount! + stats.reviewsCount!;
        return {
            value: Math.max(aggregateCount, visibleOriginalActivityCount),
            isLowerBound: visibleOriginalActivityCount > aggregateCount,
        };
    }

    return visibleOriginalActivityCount > 0
        ? { value: visibleOriginalActivityCount, isLowerBound: true }
        : { value: null, isLowerBound: false };
};
