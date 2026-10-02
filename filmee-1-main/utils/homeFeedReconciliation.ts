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
