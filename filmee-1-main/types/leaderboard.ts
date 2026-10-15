export interface LeaderboardEntry {
    rank: number;
    userId: string;
    username: string;
    displayName: string;
    avatar?: string;
    reviews: number;
    pendingReviews: number;
    points: number;
    reviewId?: string;
}

export interface LeaderboardReview {
    id: string;
    userId: string;
    displayName: string;
    username: string;
    movieTitle: string;
    publishedAt: string;
    contentHash: string;
    approved: boolean;
    socialPostUrl: string | null;
}

export interface LeaderboardApprovalQueue {
    reviews: LeaderboardReview[];
    total: number;
    pending: number;
    updatedAt: string;
}

export interface LeaderboardData {
    contestId: string;
    startsAt: string;
    endsAt: string;
    state: 'upcoming' | 'live' | 'closed';
    updatedAt: string;
    participants: number;
    approvedParticipants: number;
    entries: LeaderboardEntry[];
    member: LeaderboardEntry | null;
}

export interface RaffleDraw {
    contestId: string;
    winnerId: string;
    winnerName: string;
    winnerUsername: string;
    reviewId: string;
    poolSize: number;
    poolHash: string;
    drawnBy: string;
    drawnAt: string;
}
