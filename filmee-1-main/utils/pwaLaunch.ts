export function isStandaloneDisplayMode() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
    const standaloneMedia = typeof window.matchMedia === 'function'
        && window.matchMedia('(display-mode: standalone)').matches;
    return standaloneMedia || navigatorWithStandalone.standalone === true;
}

function isFreshDocumentNavigation() {
    if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
        return true;
    }

    const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    return !entry || entry.type === 'navigate';
}

/**
 * Older iOS Home Screen installs retain the URL captured at install time, so
 * changing the manifest start_url from /home to / does not migrate them.
 * Run this once, before React Router starts, to move only a cold standalone
 * /home document launch to the public root. In-app navigation already has a
 * router history index and the current Home manifest shortcut is marked.
 */
export function migrateLegacyStandaloneHomeLaunch() {
    if (!isStandaloneDisplayMode()) return false;
    if (window.location.pathname !== '/home') return false;
    if (window.location.search || window.location.hash) return false;
    if (Number(window.history.state?.idx ?? 0) > 0) return false;
    if (!isFreshDocumentNavigation()) return false;

    window.history.replaceState(window.history.state ?? {}, '', '/');
    return true;
}
