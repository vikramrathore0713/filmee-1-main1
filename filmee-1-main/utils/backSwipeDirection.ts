/** Resolve intent from distance/direction, never from swipe speed. */
export function backSwipeDirection(dx: number, dy: number): 'pending' | 'back' | 'native' {
    const horizontal = Math.abs(dx), vertical = Math.abs(dy);
    // Discard this gesture permanently once reading/leftward intent is clear.
    if ((vertical >= 8 && vertical >= horizontal) || dx <= -20) return 'native';
    // Thumb jitter near 45 degrees must not claim the native vertical scroller.
    if (dx >= 20 && dx >= vertical * 1.5) return 'back';
    return 'pending';
}
