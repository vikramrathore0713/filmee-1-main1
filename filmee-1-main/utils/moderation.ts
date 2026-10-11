// The existing @teamfilmee Firebase account, verified against its profile.
// Keep this UID aligned with isContentModerator() in firestore.rules. An
// editable username or client-supplied isAdmin flag must never grant this role.
export const CONTENT_MODERATOR_ID = 'fsvk8oEyojbDkvSWdM68LdNUGvA3';

export function canModerateContent(userId?: string | null): boolean {
    return userId === CONTENT_MODERATOR_ID;
}
