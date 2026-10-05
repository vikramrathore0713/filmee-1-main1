/** Resolve intent from distance/direction, never from swipe speed. */
export function backSwipeDirection(dx: number, dy: number): 'pending' | 'back' | 'native' {
    const horizontal = Math.abs(dx), vertical = Math.abs(dy);
    // Discard this gesture permanently once reading/leftward intent is clear.
    if ((vertical >= 8 && vertical >= horizontal) || dx <= -20) return 'native';
    // Thumb jitter near 45 degrees must not claim the native vertical scroller.
    if (dx >= 20 && dx >= vertical * 1.5) return 'back';
    return 'pending';
}

/** Reserve the browser's left-edge Back gesture on mobile WebKit. */
export function browserOwnsBackSwipe(startX: number, environment: {
    userAgent: string; platform: string; maxTouchPoints: number; standalone: boolean;
}) {
    const appleMobile = /iPad|iPhone|iPod/.test(environment.userAgent)
        || (/Mac/.test(environment.platform) && environment.maxTouchPoints > 1);
    return appleMobile && /AppleWebKit/.test(environment.userAgent) && !environment.standalone
        && startX >= 0 && startX < 24;
}
