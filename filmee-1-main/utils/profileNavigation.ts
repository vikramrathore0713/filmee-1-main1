/** Handles can change; a known account ID always names the same profile. */
export function profilePath(userId?: string, username?: string): string {
    if (userId) return `/user/${encodeURIComponent(userId)}`;
    return `/profile/${encodeURIComponent(username ?? '')}`;
}

/** External shares always use production, including from a preview or installed app. */
export function profileShareUrl(userId?: string, username?: string): string {
    const handle = username?.trim();
    return `https://filmeeweb.com${handle ? profilePath(undefined, handle) : profilePath(userId)}`;
}
