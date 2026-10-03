// This is the verified, existing @iamharryghai account, not a mutable username check.
export const LEADERBOARD_APPROVER_ID = '5kvpp31VZISnXojZQRFwzbcZvtp2';
export const LEADERBOARD_CONTEST = {
    id: 'launch-2026',
    startsAt: '2026-10-30T18:30:00.000Z',
    endsAt: '2026-12-10T18:30:00.000Z',
} as const;

export function normalizeTwitterPostUrl(input: string): string | null {
    try {
        const url = new URL(input.trim());
        if (url.protocol !== 'https:' || url.username || url.password || url.port
            || !['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com', 'mobile.twitter.com'].includes(url.hostname)) return null;
        const match = url.pathname.match(/^\/([a-zA-Z0-9_]{1,15})\/status\/(\d{1,25})\/?$/);
        return match ? `https://x.com/${match[1]}/status/${match[2]}` : null;
    } catch { return null; }
}
