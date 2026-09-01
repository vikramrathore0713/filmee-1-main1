export const HOME_TOUR_INACTIVITY_MS = 183 * 24 * 60 * 60 * 1000;

/** Shows the introduction on a first visit or after a meaningful absence. */
export function shouldShowHomeTour(lastHomeOpenedAt?: string, now = Date.now()) {
    if (!lastHomeOpenedAt) return true;

    const lastOpened = new Date(lastHomeOpenedAt).getTime();
    return !Number.isFinite(lastOpened) || now - lastOpened >= HOME_TOUR_INACTIVITY_MS;
}
