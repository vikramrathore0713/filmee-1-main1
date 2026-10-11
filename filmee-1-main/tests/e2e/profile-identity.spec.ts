import { expect, test } from '@playwright/test';

const fixture = '/tests/e2e/fixtures/profile-identity.html';
const data = `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
const mode = new URLSearchParams(location.search).get('mode');
const viewer = { id:'viewer', username:'viewer', displayName:'Viewer', isProfileSetup:true };
let target = { id:'permanent-account', username:mode ? 'kaushal23' : 'kaushall', displayName:'Kaushal', profileImageUrl:'/filmee-mark.svg' };
const f = window.__profileIdentity = { handles:[], ids:[], release:null, rename:() => target = {...target, username:'kaushall'} };
export const mockDb = {
 currentUser:viewer, getMe:async () => viewer,
 getUser:async id => { f.ids.push(id); return {...target}; },
 getUserByUsername:async username => { f.handles.push(username);
   if (mode === 'pending') return new Promise(resolve => f.release = () => resolve(null));
   return target.username === username ? {...target} : null; },
 subscribeToUserStats:(_name,_id,cb) => { cb({dialogsCount:0,reviewsCount:0,watchedCount:0,watchlistCount:0,followersCount:0}); return () => {}; },
 subscribeToUserDialogs:(_id,_name,cb) => { cb([]); return () => {}; },
 subscribeToUserReviews:(_id,cb) => { cb([]); return () => {}; },
 subscribeToUserMovieInterests:(_id,cb) => { cb([]); return () => {}; },
 subscribeToFollowers:(_id,cb) => { cb(0,[],true); return () => {}; },
 getUserMoviesByUserId:async () => [], isFollowing:async () => false,
};`;

test.beforeEach(async ({ page }) => {
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: data }));
    await page.route('https://**/*', route => route.abort());
});

test('historical feed author opens the renamed account by ID and returns without a stale error', async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto(fixture);
    await page.getByRole('button', { name: "View Kaushal's profile" }).first().click();
    await expect(page).toHaveURL(/\/user\/permanent-account$/);
    await expect(page.getByText('@kaushall', { exact: true })).toBeVisible();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Home feed' })).toBeVisible();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    expect(await page.evaluate(() => (window as any).__profileIdentity.handles)).toEqual([]);
    expect(await page.evaluate(() => (window as any).__profileIdentity.ids)).toContain('permanent-account');
    await expect(page.getByRole('alert').filter({ hasText: /could not find/ })).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('a retained handle profile refreshes by resolved UID after rename and Browser Back', async ({ page }) => {
    await page.goto(`${fixture}?mode=handle`);
    await expect(page.getByText('@kaushal23', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Return to Home' }).click();
    await expect(page.getByRole('heading', { name: 'Home feed' })).toBeVisible();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await page.evaluate(() => { (window as any).__profileIdentity.rename(); window.dispatchEvent(new Event('filmee:network-restored')); });
    expect(await page.evaluate(() => (window as any).__profileIdentity.ids)).toEqual([]);
    await page.goBack();
    await expect(page.getByText('@kaushall', { exact: true })).toBeVisible();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    expect(await page.evaluate(() => (window as any).__profileIdentity.handles)).toEqual(['kaushal23']);
    expect(await page.evaluate(() => (window as any).__profileIdentity.ids)).toContain('permanent-account');
    await expect(page.getByRole('alert').filter({ hasText: /could not find/ })).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('renamed-profile.png') });
});

test('a missing lookup completing on retained hidden profile cannot show an error or redirect Home', async ({ page }) => {
    await page.goto(`${fixture}?mode=pending`);
    await expect.poll(() => page.evaluate(() => typeof (window as any).__profileIdentity.release)).toBe('function');
    await page.getByRole('button', { name: 'Return to Home' }).click();
    await expect(page.getByRole('heading', { name: 'Home feed' })).toBeVisible();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await page.evaluate(() => (window as any).__profileIdentity.release());
    // The retained route and Home remain ready after the promise has settled.
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/home');
    await expect(page.getByRole('alert').filter({ hasText: /could not find/ })).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('home-without-stale-error.png') });
});
