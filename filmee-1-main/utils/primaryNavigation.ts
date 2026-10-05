import type { NavigateFunction } from 'react-router-dom';

const primaryTabs = new Set(['/', '/home', '/popular', '/notifications', '/profile']);

/** Root tabs share one history slot; content/detail actions still push. */
export function navigatePrimaryTab(navigate: NavigateFunction, pathname: string, destination: string) {
    if (pathname === destination || pathname === '/' && destination === '/home') return;
    navigate(destination, { replace: primaryTabs.has(pathname) && primaryTabs.has(destination) });
}
