// Badge tier calculation based on review count

export type BadgeTier = 'beginner' | 'movie-buff' | 'seasoned' | null;

export interface BadgeInfo {
    tier: BadgeTier;
    gradient: string;
    checkColor: string;
    label: string;
}

/**
 * Calculate badge tier based on number of reviews
 * @param reviewCount - Total number of reviews by the user
 * @returns Badge tier or null if user doesn't qualify
 */
export function getBadgeTier(reviewCount: number): BadgeTier {
    if (reviewCount >= 100) return 'seasoned';
    if (reviewCount >= 50) return 'movie-buff';
    if (reviewCount >= 10) return 'beginner';
    return null;
}

/**
 * Get complete badge information including gradient and label
 * @param reviewCount - Total number of reviews by the user
 * @returns Badge information or null if user doesn't qualify
 */
export function getBadgeInfo(reviewCount: number): BadgeInfo | null {
    const tier = getBadgeTier(reviewCount);

    if (!tier) return null;

    const badgeConfig: Record<Exclude<BadgeTier, null>, { gradient: string; checkColor: string; label: string }> = {
        'beginner': {
            gradient: 'linear-gradient(135deg, #CD7F32 0%, #C87533 25%, #E9AB7C 50%, #CD7F32 75%, #9A5F28 100%)', // Shiny Bronze
            checkColor: '#FFFFFF', // White check for bronze
            label: 'Beginner'
        },
        'movie-buff': {
            gradient: 'linear-gradient(135deg, #E8E8E8 0%, #C0C0C0 25%, #F5F5F5 50%, #C0C0C0 75%, #A8A8A8 100%)', // Shiny Silver
            checkColor: '#1a1a1a', // Dark check for silver (better contrast)
            label: 'Movie Buff'
        },
        'seasoned': {
            gradient: 'linear-gradient(135deg, #FFD700 0%, #FFED4E 25%, #FFF9C4 50%, #FFD700 75%, #DAA520 100%)', // Shiny Gold
            checkColor: '#FFFFFF', // White check for gold
            label: 'Seasoned'
        }
    };

    return {
        tier,
        ...badgeConfig[tier]
    };
}
