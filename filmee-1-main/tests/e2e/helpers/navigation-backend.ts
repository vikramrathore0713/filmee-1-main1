import type { Page } from '@playwright/test';

/** Navigation fixtures render controlled content and never need a live account,
 * Firebase project, or interest stream. Keep imports safe in credential-free CI.
 */
export async function mockNavigationBackend(page: Page, signedIn = true) {
    const profile = JSON.stringify(signedIn ? {id: 'viewer', username: 'viewer', displayName: 'Viewer'} : null);
    await page.route('**/src/firebase.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
            const profile = ${profile};
            export const auth = {authStateReady: async () => {}, currentUser: profile && {uid: profile.id, getIdToken: async () => 'fixture-token'}};
            export const db = {}, firebaseApp = {};
            export const authPersistenceReady = Promise.resolve();
            export const loadAnalytics = async () => null;
        `,
    }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
            const profile = ${profile};
            export const authSessionService = {
                getCachedUser: () => profile, getCurrentUser: async () => profile,
                subscribe: callback => {callback(profile, {loading: false, phase: 'ready', error: null}); return () => {};},
            };
        `,
    }));
    await page.route('**/services/movieInterestSubscription.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
            export function subscribeMovieInterests(ids, viewer, publish) {
                let active = true;
                queueMicrotask(() => {if (active) publish(Object.fromEntries(ids.map(id => [id, {count: 0, interested: false, predictionCount: 0}])));});
                return () => {active = false;};
            }
        `,
    }));
}
