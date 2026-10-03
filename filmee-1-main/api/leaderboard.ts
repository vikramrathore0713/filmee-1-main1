import { buildApprovalQueue, buildLeaderboard, getLeaderboardSources, LEADERBOARD_CONTEST, readLeaderboardDocuments } from '../server/leaderboard.js';

export default async function handler(req: any, res: any) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ error: 'Method not allowed' });
    }
    const configuredProject = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
    // Some exported local environments supply the bucket domain in this variable.
    const projectId = configuredProject.replace(/\.(firebasestorage\.app|appspot\.com)$/, '');
    const apiKey = process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '';
    const query = new URL(req.url || '/api/leaderboard', 'http://localhost').searchParams;
    const memberId = query.get('member')?.slice(0, 128) || '';
    res.setHeader('Cache-Control', 'no-store');
    if (!/^[a-z][a-z0-9-]{4,62}$/.test(projectId) || !apiKey) {
        return res.status(503).json({ error: 'The leaderboard is temporarily unavailable. Please try again.' });
    }
    try {
        const results = await Promise.allSettled([
            getLeaderboardSources(projectId, apiKey),
            Date.now() < Date.parse(LEADERBOARD_CONTEST.startsAt) ? Promise.resolve([]) : readLeaderboardDocuments('leaderboard_approvals', {
                projectId, apiKey, signal: AbortSignal.timeout(10_000),
            }),
        ]);
        if (results[0].status === 'rejected' || results[1].status === 'rejected') throw new Error('Incomplete leaderboard');
        const { users, reviews } = results[0].value;
        const approvals = results[1].value;
        if (query.get('queue') === 'reviews') {
            const offset = Math.max(0, Math.min(100_000, Math.floor(Number(query.get('offset')) || 0)));
            return res.status(200).json(buildApprovalQueue(users, reviews, approvals, { offset }));
        }
        return res.status(200).json(buildLeaderboard(users, reviews, { memberId, approvals }));
    } catch (error) {
        console.error('Leaderboard read failed:', error instanceof Error ? error.message : 'Source failure');
        // Never send a partial ranking when one collection is unavailable.
        return res.status(503).json({ error: 'The leaderboard is temporarily unavailable. Please try again.' });
    }
}
