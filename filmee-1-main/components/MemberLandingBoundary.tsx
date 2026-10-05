import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useNavigate, type Location } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { recordScrollDiagnostic } from '../utils/scrollDiagnostics';

/** Resolve an obsolete signed-out landing entry before it destroys the shell. */
export function MemberLandingBoundary({ location, children }: {
    location: Location;
    children: (location: Location) => ReactNode;
}) {
    const { user } = useAuth();
    const navigate = useNavigate();
    const previous = useRef<{ account: string; location: Location } | null>(null);
    const query = new URLSearchParams(location.search);
    const passwordAction = query.has('oobCode') && ['resetPassword', 'action'].includes(query.get('mode') ?? '');
    const redirect = Boolean(user && location.pathname === '/' && !passwordAction);
    const retained = previous.current && previous.current.account === user?.id ? previous.current.location : null;
    const rendered = redirect ? retained ?? { ...location, pathname: '/home', search: '', hash: '', state: null } : location;

    useLayoutEffect(() => {
        if (redirect) return;
        if (user && !/^\/(?:$|login$|signup$|welcome$|reset-password$|theme-selection$|admin$)/.test(location.pathname)) {
            previous.current = { account: user.id, location };
        } else previous.current = null;
    }, [redirect, location, user?.id]);

    useEffect(() => {
        if (!redirect) return;
        recordScrollDiagnostic('MEMBER_LANDING_REPLACE', { from: location.pathname, fromKey: location.key,
            retainedPath: retained?.pathname, retainedKey: retained?.key });
        navigate('/home', { replace: true, state: null });
    }, [redirect, location, navigate]);

    // Keep the last shell location for the redirect commit, including its key.
    // Replacing only the browser URL after an auth page mounted is too late:
    // the feed DOM and expanded reading state would already have been lost.
    return children(rendered);
}
