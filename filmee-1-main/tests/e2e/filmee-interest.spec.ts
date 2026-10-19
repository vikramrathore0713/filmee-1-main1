import { expect, test, type Page } from '@playwright/test';
import { mockPredict } from './helpers/predict-fixture';
const rows = [
    { movieId: '656908', title: 'Ramayana: Rise of a Legend', releaseDate: '2026-11-05', totalInterested: 161000 },
    { movieId: '1003596', title: 'Avengers: Doomsday', releaseDate: '2026-12-16', totalInterested: 383000 },
    { movieId: '881903', title: 'Spirit', releaseDate: null, totalInterested: 151000 },
].map(row => ({ ...row, eventId: 'ET00439706', upcoming: true, posterPath: '/poster.jpg', observedAt: '2026-10-16T15:00:00.000Z', dailyGain: 2000, weeklyGain: 11000 }));
async function setup(page: Page, signedIn = false) {
    await mockPredict(page, { signedIn });
    await page.addInitScript(() => {
        (window as any).__interest = { selected: JSON.parse(sessionStorage.getItem('fixture-interest-selected') || '[]'), base: { '656908': 17, '1003596': 7, '881903': 0 }, predictions: {}, writes: [], fail: false, delay: false };
    });
    await page.route('**/services/movieInterestSubscription.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
 export function subscribeMovieInterests(ids,uid,publish,fail){
  const emit=()=>{const state=window.__interest;if(state.readFail){fail(new Error('offline'));return;}publish(Object.fromEntries(ids.map(id=>[id,{count:(state.base[id]||0)+(state.predictions[id]||0)+(state.selected.includes(id)?1:0),predictionCount:state.predictions[id]||0,interested:!!uid&&state.selected.includes(id)}])));};
  window.addEventListener('fixture-interest',emit);queueMicrotask(emit);return()=>window.removeEventListener('fixture-interest',emit);
 }` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
 const user=()=>localStorage.getItem('predict-fixture-user')?{id:'member',username:'member',displayName:'Public member'}:null;
 const signIn=(verify=false)=>{localStorage.setItem('predict-fixture-user','member');if(verify)localStorage.setItem('predict-fixture-verify','required');window.dispatchEvent(new Event('predict-fixture-auth'));};
 export const DEFAULT_AVATAR='/filmee-mark.svg',TMDB_API='/api/tmdb',TMDB_IMAGE_BASE='/images',TMDB_BACKDROP_BASE='/images';
 export const mockDb={get currentUser(){return user();},login:async()=>signIn(),register:async()=>signIn(true),isUsernameTaken:async()=>false,logout:async()=>{localStorage.removeItem('predict-fixture-user');window.dispatchEvent(new Event('predict-fixture-auth'));},getMe:async()=>user(),getUserMovies:async()=>[],getUserMovieStatus:async()=>null,getMovieReviews:async()=>[],getUserReviewForMovie:async()=>null,
 getMovieInterestState:async(id)=>({count:(window.__interest.base[id]||0)+(window.__interest.selected.includes(id)?1:0),interested:window.__interest.selected.includes(id)}),
 setMovieInterest:async(movie,interested)=>{const state=window.__interest;state.writes.push({id:String(movie.id),interested});const old=[...state.selected];state.selected=state.selected.filter(id=>id!==String(movie.id));if(interested)state.selected.push(String(movie.id));sessionStorage.setItem('fixture-interest-selected',JSON.stringify(state.selected));window.dispatchEvent(new Event('fixture-interest'));if(state.delay)await new Promise(resolve=>state.finish=resolve);if(state.fail){state.selected=old;sessionStorage.setItem('fixture-interest-selected',JSON.stringify(old));window.dispatchEvent(new Event('fixture-interest'));throw new Error('save rejected');}},
 subscribeToUnreadNotificationCount:(_id,cb)=>{cb(0);return()=>{};},subscribeToDialogs:cb=>{cb([]);return()=>{};},subscribeToReviews:cb=>{cb([]);return()=>{};}};` }));
    await page.route('**/api/bookmyshow-interests?tracker=1', route => route.fulfill({ json: { schemaVersion: 1, status: 'available', preparedAt: '2026-10-16T15:00:00.000Z', sourceUpdatedAt: '2026-10-16T15:00:00.000Z', lastFailure: false, windowDays: 120, movies: rows } }));
    await page.route('**/api/predict?action=discovery', route => route.fulfill({ json: { movies: rows.map((movie, rank) => ({ movie, rank: rank + 1, challenge: { accepting: true } })), status: 'available' } }));
    await page.route('**/api/tmdb*', route => {
        const endpoint = new URL(route.request().url()).searchParams.get('endpoint') || '';
        const movie = rows.find(row => endpoint === '/movie/' + row.movieId);
        return route.fulfill({ json: movie ? { id: Number(movie.movieId), title: movie.title, status: 'In Production', release_date: movie.releaseDate || '', poster_path: '/poster.jpg', genres: [], credits: { cast: [], crew: [] }, videos: { results: [] }, images: { backdrops: [], logos: [], posters: [] }, recommendations: { results: [] }, release_dates: { results: [] } } : { results: [] } });
    });
    await page.route('https://image.tmdb.org/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="360"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#171a36"/><stop offset=".5" stop-color="#73639b"/><stop offset="1" stop-color="#241923"/></linearGradient></defs><rect width="240" height="360" fill="url(#g)"/><circle cx="120" cy="150" r="63" fill="#bba8e6" opacity=".4"/></svg>' }));
    await page.goto('/bms-tracker');
    await expect(page.locator('[data-bms-movie]')).toHaveCount(3);
    await page.getByRole('tab', { name: 'FILMEE Interest', exact: true }).click();
    await expect(page.locator('[data-filmee-movie]')).toHaveCount(3);
}
const ramayana = (page: Page) => page.locator('[data-filmee-movie="656908"]');
const add = (page: Page) => ramayana(page).getByRole('button', { name: /Mark as interested/ });
const remove = (page: Page) => ramayana(page).getByRole('button', { name: /Remove interest/ });

for (const width of [320, 393, 1440]) test(`public FILMEE rankings and compact reference layout at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 }); await setup(page);
    await expect(page.locator('[data-filmee-movie]').first()).toContainText('Ramayana');
    await expect(ramayana(page)).toContainText('17 fans interested');
    await expect(ramayana(page)).not.toContainText('1,61,000');
    await expect(add(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.screenshot({ path: info.outputPath(`filmee-interest-${width}.png`), fullPage: true });
    await page.getByRole('tab', { name: 'BMS Interest', exact: true }).click();
    await expect(page.locator('[data-bms-movie="1003596"]')).toContainText('3,83,000');
    await expect(page.getByRole('tab', { name: 'Today', exact: true })).toBeVisible();
});

test('guest logs in and saves the intended film exactly once without another tap', async ({ page }) => {
    await setup(page); await add(page).click();
    const dialog = page.getByRole('dialog', { name: 'Save your interest' });
    await expect(dialog.getByRole('button', { name: 'Create account', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Log in', exact: true }).click();
    await page.getByLabel('Email or username').fill('member'); await page.getByLabel('Password', { exact: true }).fill('secret123');
    await page.getByRole('button', { name: /Sign in/i, exact: true }).click();
    await expect(page).toHaveURL(/bms-tracker\?interest=filmee/);
    await expect(remove(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(ramayana(page)).toContainText('18 fans interested');
    expect(await page.evaluate(() => (window as any).__interest.writes)).toEqual([{ id: '656908', interested: true }]);
    await page.reload(); await expect(remove(page)).toBeVisible();
    expect(await page.evaluate(() => (window as any).__interest.writes)).toHaveLength(0);
});

test('signup waits for verification then completes the intended interest once', async ({ page }) => {
    await setup(page); await add(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Create account', exact: true }).click();
    await page.getByLabel('Full name', { exact: true }).fill('Cinema Fan');
    await page.getByLabel('Email address', { exact: true }).fill('fan@example.com');
    await page.getByLabel('Password', { exact: true }).fill('secret123');
    await page.getByRole('button', { name: 'Continue to profile', exact: true }).click();
    await page.getByLabel('Username', { exact: true }).fill('cinemafan');
    await expect(page.getByText('Username is available')).toBeVisible();
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(page).toHaveURL(/verify-email/);
    expect(await page.evaluate(() => (window as any).__interest.writes)).toHaveLength(0);
    await page.getByRole('button', { name: 'I’ve verified my email' }).click();
    await expect(page).toHaveURL(/bms-tracker\?interest=filmee/);
    await expect(remove(page)).toBeVisible();
    expect(await page.evaluate(() => (window as any).__interest.writes)).toHaveLength(1);
});

test('optimistic fill locks duplicate taps, handles rollback, then adds/removes through the same details relationship', async ({ page }, info) => {
    await setup(page, true);
    await page.evaluate(() => { (window as any).__interest.delay = true; });
    await add(page).click(); await expect(remove(page)).toBeDisabled();
    await expect(remove(page)).toHaveAttribute('data-interest-activating', 'true');
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await expect(ramayana(page)).toContainText('18 fans interested');
    await remove(page).dispatchEvent('click');
    expect(await page.evaluate(() => (window as any).__interest.writes)).toHaveLength(1);
    await page.evaluate(() => { const state = (window as any).__interest; state.fail = true; state.finish(); });
    await expect(add(page)).toBeEnabled(); await expect(ramayana(page)).toContainText('17 fans interested');
    await expect(add(page)).toHaveAttribute('data-orbit-running', 'true');
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await expect(page.getByRole('alert')).toContainText('could not be saved');
    await page.evaluate(() => { (window as any).__interest.fail = false; (window as any).__interest.delay = false; });
    await add(page).click(); await expect(remove(page)).toBeEnabled();
    await page.screenshot({ path: info.outputPath('filmee-interest-selected.png'), fullPage: true });
    await ramayana(page).getByRole('link').click();
    const detail = page.getByRole('button', { name: /Remove interest\. 18 people are interested/i });
    await expect(detail).toBeVisible(); await detail.click();
    await expect(page.getByRole('button', { name: /Mark as interested\. 17 people/i })).toBeVisible();
    await page.goBack(); await expect(add(page)).toBeEnabled(); await expect(ramayana(page)).toContainText('17 fans interested');
});

test('FILMEE interest shares the sparkle and confirmed ticket flight to the visible Profile icon', async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await setup(page, true);
    await add(page).scrollIntoViewIfNeeded();
    await expect(add(page)).toHaveAttribute('data-orbit-running', 'true');
    const before = await add(page).boundingBox();
    const target = await page.locator('[data-profile-interest-target]').evaluateAll(elements => {
        for (const element of elements) {
            const rect = element.getBoundingClientRect();
            const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
            if (rect.width && rect.height && x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight)
                return { x, y };
        }
        return null;
    });
    expect(target).not.toBeNull();
    await page.evaluate(() => { (window as any).__interest.delay = true; });
    await add(page).click();
    await expect(remove(page)).toHaveAttribute('data-interest-activating', 'true');
    await expect(remove(page)).toBeDisabled();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await page.evaluate(() => {
        const state = (window as any).__interest;
        state.frames = [];
        const deadline = performance.now() + 5000;
        let appeared = false;
        const sample = () => {
            const ticket = document.querySelector('[data-interest-burst]');
            if (ticket) {
                appeared = true;
                const rect = ticket.getBoundingClientRect();
                state.frames.push({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width });
            } else if (appeared) return;
            if (performance.now() < deadline) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        state.finish();
    });
    const ticket = page.locator('[data-interest-burst]');
    await expect(ticket).toHaveCount(1);
    await expect(ticket).toHaveAttribute('aria-hidden', 'true');
    await expect(ticket).toHaveCSS('pointer-events', 'none');
    await expect(ticket).toHaveCount(0);
    const frames: { x: number; y: number; width: number }[] = await page.evaluate(() => (window as any).__interest.frames);
    expect(frames.length).toBeGreaterThan(2);
    expect(Math.hypot(frames[0].x - (before!.x + before!.width / 2), frames[0].y - (before!.y + before!.height / 2))).toBeLessThan(25);
    expect(Math.hypot(frames.at(-1)!.x - target!.x, frames.at(-1)!.y - target!.y)).toBeLessThan(20);
    expect(frames.at(-1)!.width).toBeLessThan(Math.max(...frames.map(frame => frame.width)) * 0.8);
    const after = await remove(page).boundingBox();
    expect(after!.width).toBeCloseTo(before!.width, 1);
    expect(after!.height).toBeCloseTo(before!.height, 1);
    await expect(remove(page)).toHaveAttribute('data-orbit-running', 'false');
    await page.screenshot({ path: info.outputPath('filmee-interest-shared-effect.png') });
    // A hidden/absent Profile destination must still acknowledge the save.
    await page.locator('[data-profile-interest-target]').evaluateAll(elements => elements.forEach(element => element.removeAttribute('data-profile-interest-target')));
    await page.evaluate(() => { (window as any).__interest.delay = false; });
    await remove(page).click();
    await expect(page.getByText('Removed from your interests', { exact: true })).toBeVisible();
    await add(page).click();
    await expect(page.getByText('Added to your interests', { exact: true })).toBeVisible();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
});

test('FILMEE removal cancels the ticket and late acknowledgements cannot animate a hidden retained route', async ({ page }) => {
    await page.route('**/pages/Home.tsx*', route => route.fulfill({ contentType: 'application/javascript', body: 'export default function Home(){return "Fixture home";}' }));
    await setup(page, true);
    await add(page).click();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(1);
    await remove(page).click();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await expect(add(page)).toHaveAttribute('data-orbit-running', 'true');
    await page.evaluate(() => { (window as any).__interest.delay = true; });
    await add(page).click();
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.getByText('Fixture home', { exact: true })).toBeVisible();
    await page.evaluate(() => (window as any).__interest.finish());
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await page.goBack();
    await expect(remove(page)).toBeEnabled();
    await expect(remove(page)).not.toHaveAttribute('data-interest-activating');
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
});

test('FILMEE reduced motion uses a stationary fading ticket and stable selected feedback', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setup(page, true);
    await add(page).click();
    await expect(remove(page)).not.toHaveAttribute('data-interest-activating');
    await expect(remove(page).locator('.movie-interest-orbit')).toHaveCSS('display', 'none');
    const ticket = page.locator('[data-interest-burst]');
    await expect(ticket).toHaveCount(1);
    const frames = await ticket.evaluate(async element => {
        const result: { x: number; y: number; width: number }[] = [];
        for (let i = 0; i < 3 && element.isConnected; i++) {
            const rect = element.getBoundingClientRect();
            result.push({ x: rect.x, y: rect.y, width: rect.width });
            await new Promise(requestAnimationFrame);
        }
        return result;
    });
    expect(frames.length).toBeGreaterThan(1);
    expect(Math.max(...frames.map(frame => frame.x)) - Math.min(...frames.map(frame => frame.x))).toBeLessThan(1);
    expect(Math.max(...frames.map(frame => frame.y)) - Math.min(...frames.map(frame => frame.y))).toBeLessThan(1);
    expect(Math.max(...frames.map(frame => frame.width)) - Math.min(...frames.map(frame => frame.width))).toBeLessThan(1);
    await expect(ticket).toHaveCount(0);
    await expect(remove(page)).toHaveAttribute('aria-pressed', 'true');
});

test('public live counts reorder movies and keep the selected state scoped to the viewer', async ({ page }) => {
    await setup(page, true);
    await page.evaluate(() => { (window as any).__interest.base['881903'] = 32; window.dispatchEvent(new Event('fixture-interest')); });
    await expect(page.locator('[data-filmee-movie]').first()).toContainText('Spirit');
    await expect(page.locator('[data-filmee-movie="881903"]')).toContainText('32 fans interested');
    await expect(add(page)).toHaveAttribute('aria-pressed', 'false');
});

test('saved predictions add to the total without marking the manual button Interested', async ({ page }) => {
    await setup(page, true);
    await page.evaluate(() => { (window as any).__interest.predictions['656908'] = 4; window.dispatchEvent(new Event('fixture-interest')); });
    await expect(ramayana(page)).toContainText('21 fans interested');
    await expect(add(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => (window as any).__interest.writes)).toHaveLength(0);
    await add(page).click(); await expect(remove(page)).toBeEnabled();
    await expect(ramayana(page)).toContainText('22 fans interested');
    await ramayana(page).getByRole('link').click();
    await page.getByRole('button', { name: /Remove interest\. 22 people are interested/i }).click();
    await expect(page.getByRole('button', { name: /Mark as interested\. 21 people/i })).toBeVisible();
    await page.goBack(); await expect(add(page)).toBeEnabled();
    await expect(ramayana(page)).toContainText('21 fans interested');
});

test('cancelled account choice, loading errors, search and reduced motion are safe', async ({ page }) => {
    await setup(page); await add(page).click(); await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    expect(await page.evaluate(() => (window as any).__interest.writes)).toHaveLength(0);
    await page.getByRole('button', { name: 'Search movies', exact: true }).click();
    await page.getByRole('searchbox').fill('not-a-movie'); await expect(page.getByText('No upcoming movies match your search.')).toBeVisible();
    await page.getByRole('searchbox').fill('');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await add(page).evaluate(el => parseFloat(getComputedStyle(el).transitionDuration))).toBeLessThanOrEqual(.001);
    await page.evaluate(() => { (window as any).__interest.readFail = true; window.dispatchEvent(new Event('fixture-interest')); });
    await expect(page.getByRole('alert')).toContainText('could not update');
    await page.evaluate(() => { (window as any).__interest.readFail = false; });
    await page.getByRole('button', { name: 'Retry', exact: true }).click(); await expect(page.getByRole('alert')).toHaveCount(0);
});

test('standalone iOS-style layout fits, unavailable reads never invent counts, and empty catalogues are explicit', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }));
    await page.setViewportSize({ width: 393, height: 852 }); await setup(page);
    await page.evaluate(() => { (window as any).__interest.readFail = true; });
    await page.getByRole('tab', { name: 'BMS Interest', exact: true }).click();
    await page.getByRole('tab', { name: 'FILMEE Interest', exact: true }).click();
    await expect(page.getByText('FILMEE interest is temporarily unavailable.')).toBeVisible();
    await expect(page.locator('[data-filmee-movie]')).toHaveCount(0);
    await page.evaluate(() => { (window as any).__interest.readFail = false; });
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.locator('[data-filmee-movie]')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.route('**/api/bookmyshow-interests?tracker=1', route => route.fulfill({ json: { schemaVersion: 1, status: 'empty', preparedAt: '2026-10-16T15:00:00.000Z', sourceUpdatedAt: '2026-10-16T15:00:00.000Z', lastFailure: false, windowDays: 120, movies: [] } }));
    await page.route('**/api/predict?action=discovery', route => route.fulfill({ json: { movies: [], status: 'empty' } }));
    await page.evaluate(() => localStorage.removeItem('filmee:bms-tracker:v1'));
    await page.reload(); await expect(page.getByText('No upcoming movies yet. Check back soon.')).toBeVisible();
});
