import { expect, test } from '@playwright/test';

for (const mediaType of ['movie', 'tv']) {
    test(`${mediaType} Watched/Watchlist buttons and profile stay synchronized while confirmation is pending`, async ({ page }) => {
        await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({
            contentType: 'application/javascript',
            body: `export const useAuth = () => ({ user: { id: 'viewer', username: 'viewer' }, loading: false });`,
        }));
        await page.route('**/src/firebase.ts*', route => route.fulfill({
            contentType: 'application/javascript', body: 'export const db = {}; export const auth = {}; export const firebaseApp = {};',
        }));
        await page.route('**/firebase_firestore.js*', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
export const collection = (...parts) => ({ parts });
export const doc = (_db, _collection, id) => ({ id });
export const query = (...parts) => ({ parts });
export const where = (...parts) => ({ parts });
export const getDocs = async () => ({ docs: [] });
export const onSnapshot = (_query, callback) => { callback({ docs: [] }); return () => {}; };
export const writeBatch = () => ({
    set: () => {}, delete: () => {},
    commit: () => { window.__libraryCommits = (window.__libraryCommits || 0) + 1; return new Promise(() => {}); },
});
export const getDoc = async () => ({ exists: () => false });
export const addDoc = async () => {}; export const setDoc = async () => {}; export const updateDoc = async () => {};
export const deleteDoc = async () => {}; export const orderBy = () => {}; export const limit = () => {};
export const startAfter = () => {}; export const documentId = () => {}; export const getCountFromServer = () => {};
export const increment = () => {}; export const runTransaction = () => {};`,
        }));
        await page.route('**/mockDb.ts*', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
import { getLibraryStatus, setLibraryStatus, subscribeToLibraryMovies } from '/services/movieLibraryService.ts';
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_API = '/api/tmdb';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
const viewer = { id: 'viewer', username: 'viewer', displayName: 'Library Tester', isProfileSetup: true };
export const mockDb = {
    currentUser: viewer, getMe: async () => viewer, getUser: async () => viewer,
    getUserByUsername: async () => viewer, subscribeToUserDialogs: (_id, _username, callback) => { callback([]); return () => {}; },
    getUserMovieStatus: id => getLibraryStatus(viewer.id, id),
    setUserMovieStatus: (movie, status) => setLibraryStatus(viewer.id, movie, status),
    subscribeToUserMovies: subscribeToLibraryMovies,
    getMovieReviews: async () => [], getUserReviewForMovie: async () => null,
    getMovieInterestState: async () => ({ interested: false, count: 0 }),
    getUserMovieInterests: async () => [], getUserPredictions: async () => [],
    getBadgeEligibleReviewCount: async () => 0,
    subscribeToUserReviews: (_id, callback) => { callback([]); return () => {}; },
    subscribeToUserStats: (_username, _id, callback) => {
        callback({ dialogsCount: 0, reviewsCount: 0, watchedCount: 0, watchlistCount: 0, followersCount: 0 }); return () => {};
    },
    subscribeToFollowers: (_id, callback) => { callback(0, [], true); return () => {}; },
};`,
        }));
        await page.route('**/services/experienceService.ts*', route => route.fulfill({
            contentType: 'application/javascript', body: 'export const getWeeklyExperienceMovie = async () => null;',
        }));
        await page.route('**/api/tmdb?**', route => route.fulfill({ json: {
            id: 42, title: 'Saved Film', name: 'Saved Film', release_date: '2000-01-01', first_air_date: '2000-01-01',
            genres: [], overview: 'A film for the library.', credits: { cast: [], crew: [] },
            videos: { results: [] }, images: { backdrops: [], posters: [], logos: [] }, recommendations: { results: [] },
        } }));
        await page.goto(`/tests/e2e/fixtures/movie-library.html?type=${mediaType}`);
        const watched = page.getByRole('button', { name: 'Watched', exact: true });
        const watchlist = page.getByRole('button', { name: 'Watchlist', exact: true });
        await watched.click();
        await expect(watched).toHaveAttribute('aria-pressed', 'true');
        await expect(watched).toBeEnabled();
        await expect(watched.locator('.animate-spin')).toHaveCount(0);
        await page.getByRole('link', { name: 'My library' }).click();
        await page.getByRole('tab', { name: /^Watched/ }).click();
        const card = page.getByRole('button', { name: 'Open Saved Film' });
        await expect(card).toBeVisible();
        await card.click();
        await expect(watched).toHaveAttribute('aria-pressed', 'true');
        await watchlist.click();
        await expect(watchlist).toHaveAttribute('aria-pressed', 'true');
        await expect(watched).toHaveAttribute('aria-pressed', 'false');
        await expect(watchlist).toBeEnabled();
        await expect(watchlist.locator('.animate-spin')).toHaveCount(0);
        await page.getByRole('link', { name: 'My library' }).click();
        await page.getByRole('tab', { name: /^Watched/ }).click();
        await expect(card).toHaveCount(0);
        await page.getByRole('tab', { name: /^Watchlist/ }).click();
        await expect(card).toBeVisible();
        await card.click();
        await expect(watchlist).toHaveAttribute('aria-pressed', 'true');
        await watchlist.click();
        await expect(watchlist).toHaveAttribute('aria-pressed', 'false');
        await page.getByRole('link', { name: 'My library' }).click();
        await page.getByRole('tab', { name: /^Watchlist/ }).click();
        await expect(card).toHaveCount(0);
        await expect(page.getByText('That change could not be saved. Please try again.')).toHaveCount(0);
        expect(await page.evaluate(() => (window as unknown as { __libraryCommits: number }).__libraryCommits)).toBe(1);
    });
}
