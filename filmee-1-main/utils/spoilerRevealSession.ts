const SPOILER_REVEAL_PREFIX = 'filmee:spoiler-revealed:';

export function wasSpoilerRevealed(contentId?: string | null): boolean {
    if (!contentId) return false;

    try {
        return sessionStorage.getItem(`${SPOILER_REVEAL_PREFIX}${contentId}`) === '1';
    } catch {
        return false;
    }
}

export function rememberSpoilerReveal(contentId?: string | null): void {
    if (!contentId) return;

    try {
        sessionStorage.setItem(`${SPOILER_REVEAL_PREFIX}${contentId}`, '1');
    } catch {
        // Session persistence is an enhancement; revealing must still work.
    }
}
