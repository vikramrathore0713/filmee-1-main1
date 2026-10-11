/** Handles can change; a known account ID always names the same profile. */
export function profilePath(userId?: string, username?: string): string {
    if (userId) return `/user/${encodeURIComponent(userId)}`;
    return `/profile/${encodeURIComponent(username ?? '')}`;
}
