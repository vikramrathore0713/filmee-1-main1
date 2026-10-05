import { useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { debugNavigationLifecycle } from '../utils/navigationLifecycle';

function Observer() {
    const location = useLocation();
    const type = useNavigationType();
    useLayoutEffect(() => { debugNavigationLifecycle('REACT_ROUTE', { pathname: location.pathname,
        search: location.search, hash: location.hash, key: location.key, navigationType: type });
    }, [location, type]);
    return null;
}
export function NavigationLifecycleRouter() {
    return window.__FILMEE_NAV_LIFECYCLE__?.enabled ? <Observer /> : null;
}
