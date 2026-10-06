interface HomePostIdentity {
    id: string;
    isRetweet?: boolean;
    originalId?: string;
}

/** The original and all hydrated repost rows share one deletion target. */
export const getHomePostId = (post: HomePostIdentity): string => (
    post.isRetweet && post.originalId ? post.originalId : post.id
);

export const withoutDeletedHomePosts = <T extends HomePostIdentity>(
    posts: T[], deletedIds: ReadonlySet<string>,
): T[] => posts.filter((post) => !deletedIds.has(getHomePostId(post)));

/** A live query backfills older rows after deletion; those are not new posts. */
export const getNewHomePosts = <T extends HomePostIdentity & { createdAt: string }>(
    previousWindow: T[], nextWindow: T[], newestSeenCreatedAt = '',
): T[] => {
    const previousIds = new Set(previousWindow.map((post) => post.id));
    const newestCreatedAt = previousWindow.reduce((newest, post) => (
        post.createdAt > newest ? post.createdAt : newest
    ), newestSeenCreatedAt);
    return nextWindow.filter((post) => (
        !previousIds.has(post.id) && post.createdAt >= newestCreatedAt
    ));
};

/** Only rows still inside the next raw query boundary are confirmed removed.
 * Older rows may merely have fallen outside its limit and must stay paginated. */
export const getConfirmedMissingHomePosts = <T extends HomePostIdentity & { createdAt: string }>(
    previous: T[], next: T[], cursor: { id: string; createdAt: string } | null, hasMore: boolean,
): T[] => {
    const ids = new Set(next.map(post => post.id));
    return previous.filter(post => !ids.has(post.id) && (!hasMore || Boolean(cursor && (
        post.createdAt > cursor.createdAt || post.createdAt === cursor.createdAt && post.id >= cursor.id
    ))));
};

export const withoutMissingHomePosts = <T extends HomePostIdentity>(posts: T[], missing: HomePostIdentity[]): T[] => {
    const ids = new Set(missing.map(post => post.id));
    const originals = new Set(missing.filter(post => !post.isRetweet).map(post => post.id));
    return posts.filter(post => !ids.has(post.id) && !originals.has(getHomePostId(post)));
};
