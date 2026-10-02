export const HOME_TOUR_INACTIVITY_MS = 183 * 24 * 60 * 60 * 1000;

/** Shows the introduction on a first visit or after a meaningful absence. */
export function shouldShowHomeTour(lastHomeOpenedAt?: string, now = Date.now()) {
    if (!lastHomeOpenedAt) return true;

    const lastOpened = new Date(lastHomeOpenedAt).getTime();
    return !Number.isFinite(lastOpened) || now - lastOpened >= HOME_TOUR_INACTIVITY_MS;
}

export type HomeTourRect = { top: number; left: number; width: number; height: number };
export type HomeTourPlacement = 'above' | 'below' | 'right' | 'center';

/** Keep a tour card beside its target, including bottom navigation and the desktop rail. */
export function positionHomeTourCard(
    anchor: HomeTourRect | null,
    cardHeight: number,
    viewport: HomeTourRect,
    preferred: 'above' | 'below',
) {
    const margin = 12;
    const gap = 18;
    const width = Math.min(384, viewport.width - margin * 2);
    const minLeft = viewport.left + margin;
    const minTop = viewport.top + margin;
    const maxRight = viewport.left + viewport.width - margin;
    const maxBottom = viewport.top + viewport.height - margin;
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

    if (!anchor) {
        const maxHeight = viewport.height - margin * 2;
        return {
            placement: 'center' as HomeTourPlacement,
            left: viewport.left + (viewport.width - width) / 2,
            top: minTop + Math.max(0, (maxHeight - cardHeight) / 2),
            width,
            maxHeight,
        };
    }

    // On desktop, the Create and Popular targets live in the left navigation rail.
    if (anchor.left - viewport.left < 90 && viewport.width >= 1024) {
        return {
            placement: 'right' as HomeTourPlacement,
            left: anchor.left + anchor.width + gap,
            top: clamp(anchor.top + (anchor.height - cardHeight) / 2, minTop, maxBottom - cardHeight),
            width,
            maxHeight: viewport.height - margin * 2,
        };
    }

    const above = anchor.top - gap - minTop;
    const below = maxBottom - anchor.top - anchor.height - gap;
    const preferredSpace = preferred === 'above' ? above : below;
    const alternateSpace = preferred === 'above' ? below : above;
    const placement = preferredSpace >= cardHeight || preferredSpace >= alternateSpace
        ? preferred
        : preferred === 'above' ? 'below' : 'above';
    const maxHeight = Math.max(0, placement === 'above' ? above : below);
    const height = Math.min(cardHeight, maxHeight);

    return {
        placement: placement as HomeTourPlacement,
        left: clamp(anchor.left + (anchor.width - width) / 2, minLeft, maxRight - width),
        top: placement === 'above' ? anchor.top - gap - height : anchor.top + anchor.height + gap,
        width,
        maxHeight,
    };
}
