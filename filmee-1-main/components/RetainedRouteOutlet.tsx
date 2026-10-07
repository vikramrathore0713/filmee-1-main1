import { Activity, Suspense, useCallback, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { UNSAFE_LocationContext, UNSAFE_RouteContext, useLocation, useNavigate, useNavigationType, useRoutes, type Location, type NavigationType, type RouteObject } from 'react-router-dom';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { getDocumentScrollPosition, lockDocumentScroll, unlockDocumentScroll } from './ui';
import { restoreNavigationScroll } from '../utils/restoreNavigationScroll';
import { swipeTabDestination } from '../utils/navigationSwipe';
import { navigatePrimaryTab } from '../utils/primaryNavigation';
import { useNavigationSwipe } from './useNavigationSwipe';
import { RouteVisibility } from './RouteVisibility';
import { useReviewNavigation } from './ReviewNavigation';
import { RouteScrollRestoration } from './RouteScrollRestoration';
import { useScrollDiagnosticState } from './ScrollDiagnostics';
import '../src/styles/app-navigation.css';

const ease = [0.32, 0.72, 0, 1] as const;
const tabs = new Set(['/home', '/popular', '/profile', '/notifications', '/news', '/experience', '/leaderboard', '/search']);
const transient = /^\/(?:compose|review|reply|reset-password)$/;
interface Entry { id: string; location: Location; type: NavigationType; node: ReactNode; scroll: number }
interface Transition { from: string; to: string; back: boolean; tab: boolean; ready: boolean; preview?: boolean; primarySwipe?: boolean }
interface State { key: string; active: string; entries: Entry[]; transition: Transition | null }

/** Match within the retained location, including a first visit during a drag.
 * Using the same renderer before and after commit preserves the destination DOM.
 */
function RetainedPage({ routes }: { routes: RouteObject[] }) {
    return useRoutes(routes);
}

function Ready({ destination, revision, onReady }: { destination: string; revision: string; onReady: (destination: string, revision: string) => void }) {
    useLayoutEffect(() => onReady(destination, revision), [destination, revision, onReady]);
    return null;
}

function completeTransition(previous: State): State {
    if (!previous.transition) return previous;
    const active = previous.transition.to;
    return {...previous, active, transition: null,
        entries: previous.entries.filter(entry => entry.id === active || !transient.test(entry.id))};
}

/** A shared shell, live visited pages, and simultaneous outgoing/incoming paints.
 * Primary pages retain DOM/state. Public forms use Activity to pause auth effects.
 * The cache is bounded; account changes replace this entire component.
 */
export function RetainedRouteOutlet({ fallback, publicFlow = false, navigationInset = false }: { fallback?: ReactNode; publicFlow?: boolean; navigationInset?: boolean }) {
    const location = useLocation();
    const routerType = useNavigationType();
    // Routes with an explicit background location report POP even on a PUSH.
    const reviewNavigation = useReviewNavigation();
    const type = reviewNavigation?.navigationType ?? routerType;
    const routeContext = useContext(UNSAFE_RouteContext);
    const routes = routeContext.matches[routeContext.matches.length - 1].route.children ?? [];
    const outlet = <RetainedPage routes={routes} />;
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();
    const scrollScope = useId();
    const progress = useMotionValue(0);
    const right = useTransform(progress, value => `${(1 - value) * 100}%`);
    const parallax = useTransform(progress, value => `${value * -24}%`);
    const backRight = useTransform(progress, value => `${value * 100}%`);
    const backParallax = useTransform(progress, value => `${(1 - value) * -24}%`);
    const fullLeft = useTransform(progress, value => `${value * -100}%`);
    const backFullLeft = useTransform(progress, value => `${(1 - value) * -100}%`);
    const positions = useRef(new Map<string, number>());
    const history = useRef<string[]>([location.pathname]);
    const containers = useRef(new Map<string, HTMLElement>());
    const animation = useRef<ReturnType<typeof animate> | null>(null);
    const viewport = useRef<HTMLDivElement>(null);
    const gestureCommit = useRef(false);
    const swipe = useRef<{ to: string; back: boolean; primary: boolean; committed?: boolean } | null>(null);
    const restore = useRef<(() => void) | undefined>(undefined);
    const [state, setState] = useState<State>(() => ({ key: location.key, active: location.pathname,
        entries: [{id: location.pathname, location, type, node: outlet, scroll: 0}], transition: null }));

    if (state.key !== location.key) {
        const current = state.entries.find(entry => entry.id === state.active)!;
        if (!state.transition) {
            current.scroll = getDocumentScrollPosition();
            positions.current.set(current.location.key, current.scroll);
        }
        const target = state.entries.find(entry => entry.id === location.pathname);
        const samePage = state.active === location.pathname;
        const sameUrl = samePage && current.location.search === location.search && current.location.hash === location.hash;
        const scroll = sameUrl ? current.scroll : (type === 'POP' ? positions.current.get(location.key) : undefined) ?? target?.scroll ?? 0;
        const incoming: Entry = { id: location.pathname, location, type, node: outlet, scroll };
        const committedSwipe = swipe.current?.committed && swipe.current.to === incoming.id ? swipe.current : null;
        if (!committedSwipe) { swipe.current = null; gestureCommit.current = false; }
        const back = committedSwipe ? committedSwipe.back : type === 'POP' && history.current.includes(incoming.id);
        if (type === 'PUSH' && !samePage && history.current[history.current.length - 1] !== incoming.id) history.current.push(incoming.id);
        else if (type === 'REPLACE') history.current[history.current.length - 1] = incoming.id;
        else if (back) history.current = history.current.slice(0, history.current.lastIndexOf(incoming.id) + 1);
        const entries = [...state.entries.filter(entry => entry.id !== incoming.id), incoming];
        // Keep primary screens plus a small recent detail stack, never every title visited.
        while (entries.length > 16) {
            const index = entries.findIndex(entry => entry.id !== state.active && entry.id !== incoming.id && !tabs.has(entry.id));
            if (index < 0) break;
            entries.splice(index, 1);
        }
        setState({key: location.key, active: samePage ? incoming.id : state.active, entries,
            transition: samePage ? null : {from: state.active, to: incoming.id, back,
                tab: !committedSwipe && tabs.has(current.id) && tabs.has(incoming.id),
                primarySwipe: committedSwipe?.primary, ready: false}});
    }

    const transition = state.transition;
    useScrollDiagnosticState('RetainedRouteOutlet', () => ({ pathname: location.pathname, routerKey: location.key,
        active: state.active, currentKey: state.key, transitionFrom: transition?.from, transitionTo: transition?.to,
        transitionTab: transition?.tab, transitionReady: transition?.ready, transitionPreview: transition?.preview,
        retainedKeys: state.entries.map(entry => `${entry.id}:${entry.location.key}:${entry.scroll}`).join('|') }));
    const ready = useCallback((destination: string, revision: string) => {
        setState(previous => {
            if (!previous.transition || previous.transition.to !== destination || previous.key !== revision || previous.transition.ready) return previous;
            // Tabs use one document scroller and swap before paint. A zero-time
            // slide still creates an offscreen fixed layer and another RAF,
            // changing sticky-header/scroll geometry during the handoff.
            if (previous.transition.tab && !previous.transition.preview) return completeTransition(previous);
            return {...previous, transition: {...previous.transition, ready: true}};
        });
    }, []);
    const finished = useCallback(() => {
        swipe.current = null;
        setState(completeTransition);
    }, []);

    useLayoutEffect(() => {
        if (!transition) {
            const entry = state.entries.find(item => item.id === state.active)!;
            restore.current?.();
            restore.current = restoreNavigationScroll(entry.scroll);
            return;
        }
        if (transition.tab) return;
        restore.current?.();
        lockDocumentScroll({fixBody: false});
        return () => { unlockDocumentScroll(); };
    }, [Boolean(transition && !transition.tab), state.active]);

    useLayoutEffect(() => {
        if (!transition) return;
        if (!transition.ready && !transition.preview && !gestureCommit.current) progress.set(0);
        const destination = state.entries.find(entry => entry.id === transition.to)!;
        const container = containers.current.get(destination.id);
        if (container) container.scrollTop = destination.scroll;
        if (!transition.ready || transition.preview) return;
        if (!gestureCommit.current) progress.set(0);
        gestureCommit.current = false;
        animation.current?.stop();
        animation.current = animate(progress, 1, {duration: reduceMotion || transition.tab ? 0 : 0.1 + 0.12 * (1 - progress.get()), ease, onComplete: finished});
        return () => animation.current?.stop();
    }, [transition?.from, transition?.to, transition?.ready, transition?.preview, progress, reduceMotion, finished]);

    useLayoutEffect(() => () => { restore.current?.(); animation.current?.stop(); }, []);

    const destination = (direction: 'back' | 'forward') => {
        const adjacent = direction === 'back' ? reviewNavigation?.previousLocation : reviewNavigation?.nextLocation;
        const reviewBackground = adjacent?.state?.reviewNavigation?.background as Location | undefined;
        // Forward after returning from a detail reopens that exact history entry.
        if (direction === 'forward' && adjacent && (!reviewBackground || reviewBackground.key === location.key)
            && !swipeTabDestination(adjacent.pathname, direction)) return { delta: 1, entry: adjacent.pathname };
        const tab = !publicFlow && swipeTabDestination(location.pathname, direction);
        if (tab) return { path: tab, entry: tab };
        return adjacent ? { delta: direction === 'back' ? -1 : 1, entry: adjacent.pathname } : undefined;
    };
    useNavigationSwipe(viewport, {
        enabled: (!transition || Boolean(transition.preview)) && !reviewNavigation?.active,
        canNavigate: direction => Boolean(destination(direction)),
        navigate: direction => {
            const target = destination(direction);
            if (!target || (window.history.state?.key ?? 'default') !== location.key) return;
            gestureCommit.current = Boolean(swipe.current);
            swipe.current = { to: target.entry!, back: direction === 'back', primary: Boolean(target.path), committed: true };
            if (target.path) navigatePrimaryTab(navigate, location.pathname, target.path);
            else if (target.delta) navigate(target.delta);
        },
        onDrag: (direction, distance) => {
            const target = destination(direction);
            if (!target?.entry) return;
            const cached = state.entries.some(entry => entry.id === target.entry);
            if (!cached && !target.path) return;
            if (!swipe.current) {
                swipe.current = {to: target.entry, back: direction === 'back', primary: Boolean(target.path)};
                state.entries.find(entry => entry.id === state.active)!.scroll = getDocumentScrollPosition();
                setState(previous => ({...previous,
                    entries: cached ? previous.entries : [...previous.entries, {id: target.entry!,
                        location: {...location, pathname: target.entry!, search: '', hash: '', state: null, key: `swipe:${target.entry}`},
                        type, node: <RetainedPage routes={routes} />, scroll: 0}],
                    transition: {from: previous.active, to: target.entry!, back: direction === 'back',
                        tab: false, primarySwipe: Boolean(target.path), ready: false, preview: true}}));
            }
            animation.current?.stop();
            progress.set(Math.max(0, Math.min(1, distance / innerWidth)));
        },
        onCancel: () => {
            if (!swipe.current || swipe.current.committed) return;
            animation.current?.stop();
            animation.current = animate(progress, 0, {duration: reduceMotion ? 0 : 0.14, ease,
                onComplete: () => { swipe.current = null; setState(previous => ({...previous, transition: null})); }});
        },
    });

    useLayoutEffect(() => {
        document.documentElement.classList.add('app-navigation-document');
        return () => document.documentElement.classList.remove('app-navigation-document');
    }, []);

    return <div ref={viewport} className={`app-route-viewport${publicFlow ? ' app-public-route-viewport' : ''}`} data-app-route-viewport data-active-route={state.active} data-transition={transition ? transition.preview ? 'gesture' : transition.ready ? 'moving' : 'preparing' : 'settled'}>
        <UNSAFE_LocationContext.Provider value={{location: state.entries.find(entry => entry.id === state.active)!.location, navigationType: state.entries.find(entry => entry.id === state.active)!.type}}>
            <RouteScrollRestoration scope={scrollScope} />
        </UNSAFE_LocationContext.Provider>
        {state.entries.map(entry => {
            const from = transition?.from === entry.id;
            const to = transition?.to === entry.id;
            const sliding = Boolean(transition && !transition.tab);
            const visible = entry.id === state.active || Boolean(to && sliding);
            const fixed = Boolean(to && sliding);
            const moving = transition?.ready || transition?.primarySwipe;
            const x = sliding ? transition!.back
                ? from ? moving ? backRight : 0 : transition!.primarySwipe ? backFullLeft : backParallax
                : to ? right : moving ? transition!.primarySwipe ? fullLeft : parallax : 0 : 0;
            const inset = navigationInset && /^(?:\/(?:movie|tv|person)\/[^/]+|\/movie\/[^/]+\/experience)$/.test(entry.location.pathname);
            const content = <UNSAFE_LocationContext.Provider value={{location: entry.location, navigationType: entry.type}}>
                <RouteVisibility.Provider value={visible && (!transition || to && !transition.preview) && !reviewNavigation?.active}>
                    <motion.div key={entry.id} ref={node => { if (node) containers.current.set(entry.id, node); else containers.current.delete(entry.id); }}
                        className={`app-route-view${fixed ? ' app-route-incoming' : ''}${inset ? ' app-content-inset' : ''}`}
                        hidden={!visible} inert={!visible || Boolean(transition) || undefined}
                        style={{ x, zIndex: sliding ? transition!.back ? from ? 202 : 201 : to ? 202 : undefined : undefined}}
                        data-route-path={entry.id} data-modal-scroll={fixed || undefined}>
                        <Suspense fallback={transition && !transition.primarySwipe ? null : fallback}>
                            {entry.node}
                            {to && <Ready key={`${state.key}:${transition?.preview ?? false}`} destination={entry.id} revision={state.key} onReady={ready} />}
                        </Suspense>
                    </motion.div>
                </RouteVisibility.Provider>
            </UNSAFE_LocationContext.Provider>;
            return publicFlow ? <Activity key={entry.id} mode={visible ? 'visible' : 'hidden'}>{content}</Activity> : <div key={entry.id} style={{display: 'contents'}}>{content}</div>;
        })}
    </div>;
}
