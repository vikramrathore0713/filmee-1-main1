import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { LiquidNavigation } from './LiquidNavigation';
import { TweetButton } from './TweetButton';
import { mockDb } from '../mockDb';
import { ReleaseNotificationModal } from './ReleaseNotificationModal';
import { Movie } from '../types';
import { useAuth } from './AuthProvider';
import { useNetwork } from './NetworkProvider';
import { isStandaloneDisplayMode } from './PwaProvider';

const routeScrollPositions = new Map<string, number>();
const routePrefetchers: Record<string, () => Promise<unknown>> = {
    Home: () => import('../pages/Home'),
    News: () => import('../pages/News'),
    Search: () => import('../pages/Search'),
    Popular: () => import('../pages/Videos'),
    Notifications: () => import('../pages/Notifications'),
    Profile: () => import('../pages/Profile'),
};

function prefetchRoute(label: string | null) {
    if (!label) return;
    void routePrefetchers[label]?.();
}

function RouteScrollRestoration() {
    const location = useLocation();
    const navigationType = useNavigationType();
    const locationKey = location.key;

    useEffect(() => {
        const previousRestoration = window.history.scrollRestoration;
        window.history.scrollRestoration = 'manual';
        return () => {
            window.history.scrollRestoration = previousRestoration;
        };
    }, []);

    useEffect(() => {
        const capturePosition = () => routeScrollPositions.set(locationKey, window.scrollY);
        window.addEventListener('scroll', capturePosition, { passive: true });
        capturePosition();
        return () => window.removeEventListener('scroll', capturePosition);
    }, [locationKey]);

    useLayoutEffect(() => {
        const nextPosition = navigationType === 'POP'
            ? routeScrollPositions.get(locationKey) ?? 0
            : 0;
        const root = document.documentElement;
        const previousScrollBehavior = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        window.scrollTo({ top: nextPosition, left: 0, behavior: 'auto' });
        root.style.scrollBehavior = previousScrollBehavior;
    }, [locationKey, navigationType]);

    return null;
}

function getRouteLabel(pathname: string) {
    if (pathname === '/home') return 'Home';
    if (pathname === '/search') return 'Search';
    if (pathname === '/news') return 'News';
    if (pathname === '/popular' || pathname === '/videos') return 'Popular';
    if (pathname === '/notifications') return 'Notifications';
    if (pathname === '/profile' || pathname.startsWith('/profile/')) return 'Profile';
    if (pathname === '/compose') return 'Create a post';
    if (pathname === '/review') return 'Write a review';
    if (pathname.startsWith('/review/')) return 'Review';
    if (pathname.startsWith('/movie/')) return 'Movie details';
    if (pathname.startsWith('/tv/')) return 'Series details';
    if (pathname.startsWith('/person/')) return 'Person details';
    return 'Filmee';
}

function RouteAccessibility() {
    const location = useLocation();
    const isFirstRender = useRef(true);
    const routeLabel = getRouteLabel(location.pathname);

    useEffect(() => {
        document.title = routeLabel === 'Filmee' ? 'Filmee' : `${routeLabel} · Filmee`;

        if (isFirstRender.current) {
            isFirstRender.current = false;
            return;
        }

        const frame = window.requestAnimationFrame(() => {
            document.getElementById('main-content')?.focus({ preventScroll: true });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [location.pathname, routeLabel]);

    return (
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {routeLabel}
        </span>
    );
}

export const Layout = () => {
    const { user } = useAuth();
    const { isOnline, reconnectedAt } = useNetwork();
    const location = useLocation();
    const navigate = useNavigate();
    const [releaseNotificationMovie, setReleaseNotificationMovie] = useState<Movie | null>(null);
    const [outletVersion, setOutletVersion] = useState(0);
    const isImmersiveReview = /^\/review\/[^/]+$/.test(location.pathname);
    const showNavigation = Boolean(user && !isImmersiveReview);
    const addDetailNavigationInset = Boolean(
        showNavigation && /^\/(?:movie|tv|person)\/[^/]+$/.test(location.pathname),
    );
    const showGlobalCompose = Boolean(
        showNavigation
        && location.pathname !== '/home'
        && location.pathname !== '/compose'
        && location.pathname !== '/review'
        && !location.pathname.startsWith('/review/'),
    );
    const isStandalone = isStandaloneDisplayMode();

    useEffect(() => {
        const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
        const prefetchPrimaryRoutes = () => {
            if (connection?.saveData) return;
            Object.values(routePrefetchers).forEach((prefetch) => void prefetch());
        };
        const idleWindow = window as Window & {
            requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
            cancelIdleCallback?: (handle: number) => void;
        };
        const idleHandle = idleWindow.requestIdleCallback
            ? idleWindow.requestIdleCallback(prefetchPrimaryRoutes, { timeout: 2500 })
            : window.setTimeout(prefetchPrimaryRoutes, 1400);

        const prefetchFromIntent = (event: Event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            const navButton = target.closest<HTMLElement>('nav[aria-label="Primary navigation"] button[title]');
            prefetchRoute(navButton?.getAttribute('title') ?? null);
        };
        document.addEventListener('pointerover', prefetchFromIntent, { passive: true });
        document.addEventListener('pointerdown', prefetchFromIntent, { passive: true });
        document.addEventListener('focusin', prefetchFromIntent);

        return () => {
            if (idleWindow.cancelIdleCallback && idleWindow.requestIdleCallback) idleWindow.cancelIdleCallback(idleHandle);
            else window.clearTimeout(idleHandle);
            document.removeEventListener('pointerover', prefetchFromIntent);
            document.removeEventListener('pointerdown', prefetchFromIntent);
            document.removeEventListener('focusin', prefetchFromIntent);
        };
    }, []);

    useEffect(() => {
        if (!reconnectedAt) return;
        const hasOpenComposer = document.querySelector(
            '.conversation-composer-surface, [data-review-composer-mode], form[id*="compose"]',
        );
        if (hasOpenComposer) return;
        setOutletVersion((version) => version + 1);
    }, [reconnectedAt]);

    useEffect(() => {
        const checkReleases = async () => {
            if (!user || !isOnline) return;

            try {
                const watchlist = await mockDb.getUserMovies('watchlist');
                const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

                // Check for movies released today
                const releasedToday = watchlist.find(item => {
                    // Check if we have a release date and it matches today
                    // Note: movie.release_date might be undefined for old entries, so we check existence first
                    return item.movie.release_date === today;
                });

                if (releasedToday) {
                    // Check if we've already shown this notification today
                    const lastShown = localStorage.getItem(`release_notification_${releasedToday.movieId}`);
                    if (lastShown !== today) {
                        setReleaseNotificationMovie(releasedToday.movie);
                    }
                }
            } catch (error) {
                console.error('[Releases] Unable to check the watchlist', error);
            }
        };

        checkReleases();
    }, [isOnline, user]);

    const handleCloseNotification = () => {
        if (releaseNotificationMovie) {
            const today = new Date().toISOString().split('T')[0];
            localStorage.setItem(`release_notification_${releaseNotificationMovie.id}`, today);
            setReleaseNotificationMovie(null);
        }
    };

    return (
        <div
            className="app-shell min-h-screen bg-background text-foreground"
            data-navigation={showNavigation ? 'true' : 'false'}
            data-standalone={isStandalone ? 'true' : 'false'}
            data-network={isOnline ? 'online' : 'offline'}
        >
            <a
                href="#main-content"
                className="fixed left-3 top-3 z-[calc(var(--z-toast)+1)] -translate-y-24 rounded-lg bg-foreground px-4 py-2 text-sm font-bold text-background shadow-xl transition-transform focus:translate-y-0"
            >
                Skip to content
            </a>
            <RouteScrollRestoration />
            <RouteAccessibility />
            <div
                id="main-content"
                tabIndex={-1}
                className={addDetailNavigationInset ? 'app-content-inset outline-none' : 'outline-none'}
            >
                <Outlet key={outletVersion} />
            </div>
            {showNavigation && <LiquidNavigation />}
            {showGlobalCompose && <TweetButton onClick={() => navigate('/compose')} />}

            {releaseNotificationMovie && (
                <ReleaseNotificationModal
                    movie={releaseNotificationMovie}
                    onClose={handleCloseNotification}
                />
            )}
        </div>
    );
};
