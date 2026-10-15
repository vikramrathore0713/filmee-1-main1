// The existing @teamfilmee account. Approval authority never depends on a mutable handle.
export const LEADERBOARD_APPROVER_ID = 'fsvk8oEyojbDkvSWdM68LdNUGvA3';
export const LEADERBOARD_CONTEST = {
    id: 'ramayana-raffle-2026',
    startsAt: '2026-11-04T05:00:00.000Z',
    endsAt: '2026-12-01T05:00:00.000Z',
    drawsAt: '2026-12-01T05:00:00.000Z',
    movieId: '656908',
} as const;

export function isRaffleMovie(review: { movieId?: unknown; mediaType?: unknown }) {
    return String(review.movieId) === LEADERBOARD_CONTEST.movieId && (!review.mediaType || review.mediaType === 'movie');
}

export function normalizeTwitterPostUrl(input: string): string | null {
    try {
        const url = new URL(input.trim());
        if (url.protocol !== 'https:' || url.username || url.password || url.port
            || !['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com', 'mobile.twitter.com'].includes(url.hostname)) return null;
        const match = url.pathname.match(/^\/([a-zA-Z0-9_]{1,15})\/status\/(\d{1,25})\/?$/);
        return match ? `https://x.com/${match[1]}/status/${match[2]}` : null;
    } catch { return null; }
}
