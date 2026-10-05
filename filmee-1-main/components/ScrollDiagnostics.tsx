import { useCallback, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { downloadScrollDiagnostics, recordScrollDiagnostic, recordScrollDiagnosticState, scrollDiagnosticIdentity, scrollDiagnosticsEnabled, trackScrollDiagnosticElement } from '../utils/scrollDiagnostics';

export function useScrollDiagnosticState(component: string, readState: () => Record<string, unknown>) {
    const instance = useRef<object>({});
    useLayoutEffect(() => {
        if (!scrollDiagnosticsEnabled) return;
        const id = `${component}:${scrollDiagnosticIdentity(instance.current)}`;
        recordScrollDiagnostic('COMPONENT_MOUNT', { component, instance: id });
        return () => recordScrollDiagnostic('COMPONENT_UNMOUNT', { component, instance: id });
    }, [component]);
    useLayoutEffect(() => {
        if (scrollDiagnosticsEnabled) recordScrollDiagnosticState(`${component}:${scrollDiagnosticIdentity(instance.current)}`, readState());
    });
}

export function useScrollDiagnosticElement(role: string) {
    const previous = useRef<HTMLElement | null>(null);
    return useCallback((node: HTMLElement | null) => {
        if (!scrollDiagnosticsEnabled) return;
        if (previous.current && previous.current !== node) recordScrollDiagnostic('ELEMENT_REF_DETACHED', { role, id: scrollDiagnosticIdentity(previous.current) });
        previous.current = node;
        if (node) trackScrollDiagnosticElement(node, role);
    }, [role]);
}

export function ScrollDiagnosticTools() {
    if (!scrollDiagnosticsEnabled) return null;
    return <button type="button" onClick={downloadScrollDiagnostics} style={{position: 'fixed', right: 8, bottom: 'calc(env(safe-area-inset-bottom) + 76px)',
        zIndex: 1200, background: '#fff', color: '#111', border: '1px solid #777', borderRadius: 4, padding: '4px 8px', fontSize: 12}}
        aria-label="Download scroll diagnostic trace">Save scroll trace</button>;
}

function ObservedRouter() {
    const location = useLocation();
    const navigationType = useNavigationType();
    useScrollDiagnosticState('ReactRouter', () => ({ pathname: location.pathname, search: location.search,
        key: location.key, navigationType }));
    return null;
}

export function ScrollDiagnosticRouter() {
    return scrollDiagnosticsEnabled ? <ObservedRouter /> : null;
}
