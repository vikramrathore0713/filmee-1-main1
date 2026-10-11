const VERIFIED_ACCOUNTS: ReadonlyMap<string, string> = new Map([
    ['5kvpp31VZISnXojZQRFwzbcZvtp2', 'iamharryghai'],
    ['fsvk8oEyojbDkvSWdM68LdNUGvA3', 'teamfilmee'],
]);
const LEGACY_VERIFIED_HANDLES = new Set(VERIFIED_ACCOUNTS.values());

/** Display-only policy; this must never be used to grant account permissions. */
export function getVerificationBadgeType(userId?: string | null, username?: string | null): 'blue' | undefined {
    const handle = username?.trim().replace(/^@/, '').toLowerCase();
    if (userId) {
        const verifiedHandle = VERIFIED_ACCOUNTS.get(userId);
        return verifiedHandle && (!handle || handle === verifiedHandle) ? 'blue' : undefined;
    }

    // Old posts/comments can predate author IDs. A conflicting ID never falls
    // back to its editable handle or its old stored verificationBadge field.
    return handle && LEGACY_VERIFIED_HANDLES.has(handle) ? 'blue' : undefined;
}
