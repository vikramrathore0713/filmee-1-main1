import type { NavigateFunction } from 'react-router-dom';
import { debugNavigationLifecycle } from './navigationLifecycle';

/**
 * Return within Filmee when possible, but never let a directly opened
 * standalone deep link fall through to an empty browser history entry.
 */
export function navigateBackOrHome(navigate: NavigateFunction, fallback = '/home') {
    const historyState = window.history.state as { idx?: number } | null;
    if (typeof historyState?.idx === 'number' && historyState.idx > 0) {
        debugNavigationLifecycle('APP_BACK_REQUEST', { source: 'navigateBackOrHome', delta: -1 });
        navigate(-1);
        return;
    }

    debugNavigationLifecycle('APP_BACK_REQUEST', { source: 'navigateBackOrHome', fallback, replace: true });
    navigate(fallback, { replace: true });
}
