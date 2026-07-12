import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { LiquidNavigation } from './LiquidNavigation';
import { mockDb } from '../mockDb';
import { ReleaseNotificationModal } from './ReleaseNotificationModal';
import { Movie } from '../types';
import { useAuth } from './AuthProvider';

const routeScrollPositions = new Map<string, number>();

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

export const Layout = () => {
    const { user } = useAuth();
    const [releaseNotificationMovie, setReleaseNotificationMovie] = useState<Movie | null>(null);

    useEffect(() => {
        const checkReleases = async () => {
            if (!user) return;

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
        };

        checkReleases();
    }, [user]);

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
            data-navigation={user ? 'true' : 'false'}
        >
            <RouteScrollRestoration />
            <Outlet />
            {user && <LiquidNavigation />}

            {releaseNotificationMovie && (
                <ReleaseNotificationModal
                    movie={releaseNotificationMovie}
                    onClose={handleCloseNotification}
                />
            )}
        </div>
    );
};
