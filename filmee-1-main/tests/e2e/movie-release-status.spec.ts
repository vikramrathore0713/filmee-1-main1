import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
const martyrs = JSON.parse(readFileSync(new URL('../fixtures/exorcist-martyrs-release.json', import.meta.url), 'utf8'));

async function prepare(page: import('@playwright/test').Page, movie: object) {
    await page.clock.setFixedTime(new Date('2026-10-12T12:00:00Z'));
    await page.route('https://**/*', route => route.abort());
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({ contentType: 'application/javascript', body: `export const useAuth = () => ({ user: { id: 'viewer', username: 'viewer' }, loading: false });` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_API = '/api/tmdb';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
export const mockDb = {
    getUserMovieStatus: async () => null, getMovieReviews: async () => [], getMe: async () => null,
    getMovieInterestState: async () => ({ interested: false, count: 45 }),
    setMovieInterest: async (movie, interested) => { window.__savedInterest = { movie, interested }; },
};` }));
    await page.route('**/services/experienceService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: 'export const getWeeklyExperienceMovie = async () => null;' }));
    await page.route('**/api/tmdb?**', route => route.fulfill({ json: {
        genres: [], overview: 'Darkness must be hunted.', credits: { cast: [], crew: [] },
        videos: { results: [{ key: 'test', type: 'Trailer', site: 'YouTube' }] },
        images: { backdrops: [], posters: [], logos: [] }, recommendations: { results: [] }, ...movie,
    } }));
    await page.route('**/api/bookmyshow-interests?**', route => route.fulfill({ json: { status: 'unavailable', listings: [] } }));
    await page.route('**/api/box-office**', route => route.fulfill({ json: { sourceId: null } }));
}

for (const theme of ['dark', 'light']) {
    test(`${theme}: Martyrs restores upcoming actions and uses the corrected date in interest and prediction`, async ({ page }, info) => {
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await prepare(page, martyrs);
        await page.setViewportSize({ width: 393, height: 852 });
        await page.goto('/tests/e2e/fixtures/movie-interest.html?id=1297467');
        await page.evaluate(theme => document.documentElement.classList.toggle('dark', theme === 'dark'), theme);
        await expect(page.getByRole('heading', { name: martyrs.title })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Watched', exact: true })).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Watched', exact: true })).toHaveCSS('opacity', '0.6');
        await expect(page.getByRole('button', { name: 'Review', exact: true })).toHaveCSS('opacity', '0.6');
        await expect(page.getByRole('button', { name: 'Watchlist', exact: true })).toBeEnabled();
        await expect(page.getByRole('button', { name: 'Trailer', exact: true })).toBeEnabled();
        await expect(page.getByText('2027', { exact: true })).toBeVisible();
        const interest = page.getByRole('button', { name: /Mark as interested/i });
        const prediction = page.getByRole('button', { name: 'Lock prediction' });
        await expect(interest).toBeEnabled();
        await expect(prediction).toBeEnabled();
        await expect(interest).toBeInViewport();
        await expect(prediction).toBeInViewport();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: info.outputPath(`martyrs-${theme}.png`) });
        await interest.click();
        await expect(page.getByRole('button', { name: /Remove interest/i })).toHaveAttribute('aria-pressed', 'true');
        expect(await page.evaluate(() => (window as any).__savedInterest))
            .toMatchObject({ interested: true, movie: { id: '1297467', year: 2027, release_date: '2027-03-10', releasePending: false } });
        await prediction.click();
        await expect(page.getByRole('dialog').getByRole('heading', { name: 'Prediction Vault', exact: true })).toBeVisible();
        await expect(page.getByRole('dialog')).toContainText('March 10, 2027');
        expect(errors).toEqual([]);
    });
}

test('a released movie remains watchable and reviewable with a future regional rerelease', async ({ page }) => {
    await prepare(page, { ...martyrs, status: 'Released' });
    await page.goto('/tests/e2e/fixtures/movie-interest.html?id=1297467');
    await expect(page.getByRole('button', { name: 'Watched', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Lock prediction' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Mark as interested/i })).toHaveCount(0);
});

test('undated production titles show upcoming actions without inventing a date', async ({ page }) => {
    await prepare(page, { id: 42, title: 'Undated production', status: 'In Production', release_date: '' });
    await page.goto('/tests/e2e/fixtures/movie-interest.html');
    await expect(page.getByRole('button', { name: 'Watched', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Review', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: /Mark as interested/i })).toBeEnabled();
    await page.getByRole('button', { name: 'Lock prediction' }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Prediction Vault', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Your prediction' })).toBeEditable();
    await expect(page.getByRole('dialog')).not.toContainText(/Invalid Date|1970|2026/);
});

test('King refreshes the official Hindi trailer and new backdrops on return', async ({page}) => {
    const teaser = {key:'Uu2QK9Z9X5E',type:'Teaser',site:'YouTube',name:'Title Reveal',iso_639_1:'en',official:true};
    const movie = {
        id:1145110, title:'King', original_language:'hi', status:'Post Production', release_date:'2026-12-24',
        backdrop_path:'/default.jpg', videos:{results:[teaser]},
    };
    await prepare(page, movie);
    await page.goto('/tests/e2e/fixtures/movie-interest.html?id=1145110');
    await expect(page.getByRole('button',{name:'Play Title Reveal'})).toBeAttached();
    const path = '/2dPgiPSP2UgpCQpTp7jpgMvEndI.jpg';
    const backdrops = Array.from({length:46},(_,i)=>({
        file_path:i===45?path:'/still-'+i+'.jpg',width:1434,aspect_ratio:1.777,iso_639_1:null,
    }));
    await page.route('**/api/tmdb?**', route => route.fulfill({json:{
        ...movie, genres:[], credits:{cast:[],crew:[]}, images:{backdrops,posters:[]},
        changes:{changes:[{key:'images',items:[{action:'added',time:'2026-12-15 22:48:38 UTC',value:{backdrop:{file_path:path}}}]}]},
        videos:{results:[teaser,{...teaser,type:'Trailer',name:'Official Trailer',key:'ICA0FzFn1eE',iso_639_1:'hi'}]},
    }}));
    await page.clock.setFixedTime(new Date('2026-12-16T03:00:00Z'));
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('img[fetchpriority="high"]')).toHaveAttribute('src',new RegExp(path+'$'));
    await page.getByRole('button',{name:'Play King trailer'}).click();
    await expect(page.locator('iframe[title="King trailer"]')).toHaveAttribute('src',/embed\/ICA0FzFn1eE\?/);
    await page.getByRole('button',{name:'Close trailer'}).click();
    await page.getByRole('tab',{name:/Photos/}).click();
    await expect(page.getByRole('button',{name:/Open King backdrop/})).toHaveCount(46);
    await expect(page.getByRole('img',{name:'King backdrop 1',exact:true})).toHaveAttribute('src',new RegExp(path+'$'));
});
