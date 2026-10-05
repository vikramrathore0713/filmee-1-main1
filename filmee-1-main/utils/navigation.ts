import type { NavigateFunction } from 'react-router-dom';

/**
 * Return within Filmee when possible, but never let a directly opened
 * standalone deep link fall through to an empty browser history entry.
 */
export function navigateBackOrHome(navigate: NavigateFunction, fallback = '/home') {
    const historyState = window.history.state as { idx?: number } | null;
    if (typeof historyState?.idx === 'number' && historyState.idx > 0) {
        navigate(-1);
        return;
    }

    navigate(fallback, { replace: true });
}
