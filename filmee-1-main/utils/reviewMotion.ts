/** One physical coordinate drives the review, its background and its depth. */
export const REVIEW_PARALLAX = 20;

export function reviewSettle(current: number, target: 0 | 1, reduceMotion: boolean | null, velocity = 0) {
    const distance = Math.abs(target - current);
    const direction = Math.sign(target - current);
    return {
        type: 'spring' as const,
        // A full push/Back takes 350ms. Gesture releases settle only the remaining distance.
        duration: reduceMotion ? 0 : 0.18 + 0.17 * distance,
        bounce: 0,
        // Carry the finger's velocity toward the destination, bounded below the
        // critical spring's overshoot limit. Cancelling reverses without rubber banding.
        velocity: direction * Math.min(Math.max(0, velocity * direction), distance * 14),
    };
}
