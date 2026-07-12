import React, { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { LiquidNavigation } from './LiquidNavigation';
import { mockDb } from '../mockDb';
import { ReleaseNotificationModal } from './ReleaseNotificationModal';
import { Movie } from '../types';

export const Layout = () => {
    const [releaseNotificationMovie, setReleaseNotificationMovie] = useState<Movie | null>(null);

    useEffect(() => {
        const checkReleases = async () => {
            const user = await mockDb.getMe();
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
    }, []);

    const handleCloseNotification = () => {
        if (releaseNotificationMovie) {
            const today = new Date().toISOString().split('T')[0];
            localStorage.setItem(`release_notification_${releaseNotificationMovie.id}`, today);
            setReleaseNotificationMovie(null);
        }
    };

    return (
        <div className="app-shell min-h-screen bg-background text-foreground">
            <Outlet />
            <LiquidNavigation />

            {releaseNotificationMovie && (
                <ReleaseNotificationModal
                    movie={releaseNotificationMovie}
                    onClose={handleCloseNotification}
                />
            )}
        </div>
    );
};
