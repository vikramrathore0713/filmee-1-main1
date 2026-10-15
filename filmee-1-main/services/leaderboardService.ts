import { isRaffleDemo, demoLeaderboard } from './raffleDemo';
import type { LeaderboardData } from '../types/leaderboard';
import { fetchResource } from '../utils/asyncRequest';

const cache = new Map<string, LeaderboardData>();
export const readLeaderboardCache = (memberId = '') => cache.get(memberId);

export async function fetchLeaderboard(memberId = '', signal?: AbortSignal): Promise<LeaderboardData> {
    if (isRaffleDemo()) return demoLeaderboard();
    const url = `/api/leaderboard${memberId ? `?member=${encodeURIComponent(memberId)}` : ''}`;
    const result = await fetchResource<LeaderboardData>(url, async response => {
        const data = await response.json();
        if (!Array.isArray(data.entries) || !Number.isFinite(data.approvedParticipants) || !Number.isFinite(data.participants)
            || !['upcoming', 'live', 'closed'].includes(data.state) || !Number.isFinite(Date.parse(data.updatedAt))) {
            throw new Error('Invalid leaderboard response');
        }
        return data;
    }, { signal, timeoutMs: 15_000, cache: 'no-store' });
    cache.set(memberId, result);
    return result;
}
