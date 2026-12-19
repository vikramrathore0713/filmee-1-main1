import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useReviewNavigation } from './ReviewNavigation';
import { ScrollDiagnosticTools, useScrollDiagnosticState } from './ScrollDiagnostics';
import { useLocation } from 'react-router-dom';
import { BottomNavigation } from './BottomNavigation';
import { mockDb } from '../mockDb';
import { ReleaseNotificationModal } from './ReleaseNotificationModal';
import { Movie } from '../types';
import { useAuth } from './AuthProvider';
import { useNetwork } from './NetworkProvider';
import { isStandaloneDisplayMode } from './PwaProvider';
import { prefetchMovieDetails } from '../services/tmdbService';
import { RetainedRouteOutlet } from './RetainedRouteOutlet';
import { ReviewContestPrompt } from './ReviewContestPrompt';
import { readLocalStorage, writeLocalStorage } from '../utils/browserStorage';

const routePrefetchers: Record<string, () => Promise<unknown>> = {
    Home: () => import('../pages/Home'),
    'Indian Box Office': () => import('../pages/BoxOffice'),
    'FILMEE Interest': () => import('../pages/FanInterest'),
    News: () => import('../pages/News'),
    Search: () => import('../pages/Search'),
    Popular: () => import('../pages/Videos'),
    Notifications: () => import('../pages/Notifications'),
    Profile: () => import('../pages/Profile'),
    Create: () => import('../pages/Compose'),
    Review: () => import('../pages/Review'),
    Movie: () => import('../pages/MovieDetails'),
    Person: () => import('../pages/PersonDetails'),
    Experience: () => import('../pages/Experience'),
    Leaderboard: () => import('../pages/Leaderboard'),
};

function prefetchRoute(label: string | null) {
    if (!label) return;
    void routePrefetchers[label]?.().catch(() => undefined);
}

function getRouteLabel(pathname: string) {
    if (pathname === '/home') return 'Home';
    if (pathname.startsWith('/box-office')) return 'Indian Box Office';
    if (pathname === '/filmee-interest') return 'FILMEE Interest';
    if (pathname === '/search') return 'Search';
    if (pathname === '/experience') return 'Experience';
    if (pathname === '/leaderboard') return 'Ramayana raffle';
    if (pathname === '/leaderboard/approval') return 'Ramayana approvals';
    if (pathname === '/experience/library') return 'Cinephile Library';
    if (pathname === '/news') return 'News';
    if (pathname === '/popular' || pathname === '/videos') return 'Popular';
    if (pathname === '/notifications') return 'Notifications';
    if (pathname === '/profile' || pathname.startsWith('/profile/') || pathname.startsWith('/user/')) return 'Profile';
    if (pathname === '/compose') return 'Create a post';
    if (pathname === '/review') return 'Write a review';
    if (pathname.startsWith('/review/')) return 'Review';
    if (/^\/movie\/[^/]+\/experience$/.test(pathname)) return 'Theatrical experience';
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
    const { isOnline } = useNetwork();
    const location = useLocation();
    const reviewNavigation = useReviewNavigation();
    const [releaseNotificationMovie, setReleaseNotificationMovie] = useState<Movie | null>(null);
    const isImmersiveReview = location.pathname === '/review' || /^\/review\/[^/]+$/.test(location.pathname);
    const showNavigation = Boolean(user && !isImmersiveReview);
    const isStandalone = isStandaloneDisplayMode();
    useScrollDiagnosticState('Layout', () => ({ accountKey: user?.id ?? 'guest', path: location.pathname,
        routerKey: location.key, reviewActive: reviewNavigation?.active, showNavigation, isOnline }));

    useEffect(() => {
        const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
        const prefetchPrimaryRoutes = () => {
            if (connection?.saveData || !user) return;
            // Warm common routes before the first tap; title data still waits for intent.
            prefetchRoute('Home');
            prefetchRoute('FILMEE Interest');
            prefetchRoute('Indian Box Office');
            prefetchRoute('Search');
            prefetchRoute('Create');
            prefetchRoute('Movie');
        };
        const idleWindow = window as Window & {
            requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
            cancelIdleCallback?: (handle: number) => void;
        };
        const idleHandle = idleWindow.requestIdleCallback
            ? idleWindow.requestIdleCallback(prefetchPrimaryRoutes, { timeout: 2500 })
            : window.setTimeout(prefetchPrimaryRoutes, 1000);

        const prefetchFromIntent = (event: Event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            const navButton = target.closest<HTMLElement>('nav[aria-label="Primary navigation"] button[title]');
            prefetchRoute(navButton?.getAttribute('title') ?? null);
            if (connection?.saveData) return;
            const detail = target.closest<HTMLElement>('[data-detail-path], a[href]');
            const path = detail?.getAttribute('data-detail-path') ?? detail?.getAttribute('href');
            const movie = path?.match(/^\/(movie|tv)\/(\d+)$/);
            if (movie) {
                prefetchRoute('Movie');
                prefetchMovieDetails(movie[2], movie[1] as 'movie' | 'tv');
            } else if (path === '/review') prefetchRoute('Review');
            else if (path?.startsWith('/profile/') || path?.startsWith('/user/')) prefetchRoute('Profile');
            else if (path?.startsWith('/person/')) prefetchRoute('Person');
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
    }, [Boolean(user)]);

    useEffect(() => {
        let active = true;
        const checkReleases = async () => {
            if (!user || !isOnline) return;

            try {
                const watchlist = await mockDb.getUserMovies('watchlist');
                if (!active) return;
                const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

                // Check for movies released today
                const releasedToday = watchlist.find(item => {
                    // Check if we have a release date and it matches today
                    // Note: movie.release_date might be undefined for old entries, so we check existence first
                    return item.movie.release_date === today;
                });

                if (releasedToday) {
                    // Check if we've already shown this notification today
                    const lastShown = readLocalStorage(`release_notification_${releasedToday.movieId}`);
                    if (lastShown !== today) {
                        setReleaseNotificationMovie(releasedToday.movie);
                    }
                }
            } catch (error) {
                console.error('[Releases] Unable to check the watchlist', error);
            }
        };

        checkReleases();
        return () => { active = false; };
    }, [isOnline, user?.id]);

    const handleCloseNotification = () => {
        if (releaseNotificationMovie) {
            const today = new Date().toISOString().split('T')[0];
            writeLocalStorage(`release_notification_${releaseNotificationMovie.id}`, today);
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
            <RouteAccessibility />
            <ScrollDiagnosticTools />
            <motion.div
                data-review-background={reviewNavigation?.active ? "true" : "false"}
                inert={reviewNavigation?.active || undefined}
                id="main-content"
                tabIndex={-1}
                className="outline-none"
            >
                <RetainedRouteOutlet key={user?.id ?? 'guest'} navigationInset={Boolean(user)} fallback={<div className="min-h-dvh bg-background p-6" role="status">Loading Filmee</div>} />
            </motion.div>
            {user && <ReviewContestPrompt />}
            {user && <div hidden={!showNavigation} inert={!showNavigation || reviewNavigation?.active || undefined}><BottomNavigation /></div>}

            {releaseNotificationMovie && (
                <ReleaseNotificationModal
                    movie={releaseNotificationMovie}
                    onClose={handleCloseNotification}
                />
            )}
        </div>
    );
};
