export type NavigationSwipeDirection = 'pending' | 'back' | 'forward' | 'native';

/** The middle half is available at every height; both outer quarters are excluded. */
export function isMiddleSwipeStart(x: number, width: number) {
    return width > 0 && x >= width * 0.25 && x <= width * 0.75;
}

export function navigationSwipeDirection(dx: number, dy: number): NavigationSwipeDirection {
    const horizontal = Math.abs(dx), vertical = Math.abs(dy);
    if (vertical >= 8 && vertical >= horizontal) return 'native';
    if (horizontal >= 20 && horizontal >= vertical * 1.5) return dx > 0 ? 'back' : 'forward';
    return 'pending';
}

const swipeTabs = ['/home', '/popular', '/notifications', '/profile'];
export function swipeTabDestination(path: string, direction: 'back' | 'forward') {
    const index = swipeTabs.indexOf(path);
    if (index < 0) return undefined;
    return swipeTabs[(index + (direction === 'forward' ? 1 : -1) + swipeTabs.length) % swipeTabs.length];
}

/** Preserve text editing, media, ratings and native horizontally scrolling rails. */
export function ownsHorizontalInteraction(target: EventTarget | null, boundary: HTMLElement) {
    if (!(target instanceof Element)) return true;
    if (target.closest('input, textarea, select, video, audio, [role="slider"], [contenteditable="true"], [data-swipe-back-ignore], [data-navigation-swipe-ignore]')) return true;
    for (let node: Element | null = target; node && node !== boundary; node = node.parentElement) {
        if (node.scrollWidth > node.clientWidth + 1 && /^(auto|scroll)$/.test(getComputedStyle(node).overflowX)) return true;
    }
    return false;
}
