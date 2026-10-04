import { createContext, useContext, useRef } from 'react';

export const RouteVisibility = createContext(true);
export const useRouteVisible = () => useContext(RouteVisibility);
export function useRouteVisibleRef() {
    const visible = useRouteVisible();
    const ref = useRef(visible);
    ref.current = visible;
    return ref;
}
