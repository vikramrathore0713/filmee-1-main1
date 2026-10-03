import { expect, test, type Page } from '@playwright/test';

const owner = '5kvpp31VZISnXojZQRFwzbcZvtp2';
const account = { id: owner, username: 'iamharryghai', displayName: 'Harry Ghai', email: 'fixture@example.test', bio: 'Cinema brings us together.', isProfileSetup: true, profileImageUrl: '/filmee-mark.svg', lastHomeOpenedAt: '2026-10-03T00:00:00Z' };
const review = { id: 'theme-review', userId: owner, userDisplayName: account.displayName, userUsername: account.username, userAvatar: account.profileImageUrl, movieId: '100', movieTitle: 'King', movieYear: 2026, moviePoster: '', text: 'A film worth talking about.', rating: 3, createdAt: '2026-10-03T00:00:00Z', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [] };
const weekly = { id: '100', title: 'King', theatricalWeekStart: '2026-10-02', releaseDate: '2026-12-24', poster: '/filmee-mark.svg', presentationData: { resolution: '4K', aspectRatio: '2.39:1', audioFormats: ['Dolby Atmos'], language: 'Hindi', runtime: '2h 20m', source: { name: 'Fixture', verifiedAt: '2026-10-03' } }, recommendation: { label: 'Dolby Atmos', instruction: 'Choose a theater with Dolby Atmos.' }, dcpSummary: '4K · 2.39:1 · Hindi' };
const movie = { id: 100, title: 'King', name: 'King', media_type: 'movie', overview: 'A cinematic adventure.', release_date: '2026-12-24', poster_path: '/theme-poster.svg', backdrop_path: '/theme-backdrop.svg', vote_average: 8, popularity: 50, runtime: 140, genres: [{ id: 1, name: 'Drama' }], credits: { cast: [], crew: [] }, videos: { results: [] }, images: { backdrops: [], posters: [], logos: [] }, release_dates: { results: [] }, external_ids: {}, recommendations: { results: [] }, similar: { results: [] } };

async function setup(page: Page, theme = 'light') {
    await page.addInitScript(({ theme, owner }) => {
        if (!localStorage.getItem('theme')) localStorage.setItem('theme', theme);
        localStorage.setItem(`filmee:pwa-install-help-acknowledged:${owner}`, 'true');
        if (location.pathname === '/review') history.replaceState({ ...history.state, usr: { movie: { id: '100', title: 'King', year: 2026, media_type: 'movie', poster: '/filmee-mark.svg' } } }, '');
    }, { theme, owner });
    await page.route('https://**/*', route => route.abort());
    await page.route('https://image.tmdb.org/**', route => route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><rect width="342" height="513" fill="#24212d"/><text x="171" y="285" fill="white" font-size="48" text-anchor="middle">KING</text></svg>'}));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        const account = window.__themeAccount ||= { ...${JSON.stringify(account)}, theme: localStorage.getItem('theme') || 'dark' };
        export const authSessionService = { getCachedUser: () => account, subscribe: callback => { (window.__themeSubscribers ||= []).push(callback); callback(window.__themeAccount); return () => {}; } };
    ` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR='/filmee-mark.svg'; export const TMDB_API='/api/tmdb'; export const TMDB_IMAGE_BASE='/images'; export const TMDB_BACKDROP_BASE='/images';
        const account = window.__themeAccount ||= { ...${JSON.stringify(account)}, theme: localStorage.getItem('theme') || 'dark' };
        const reviews = [${JSON.stringify(review)}];
        const stats = { dialogsCount: 0, reviewsCount: 1, watchedCount: 0, watchlistCount: 0, followersCount: 0, isPartial: false };
        const methods = {
            currentUser: account, getMe: async()=>window.__themeAccount, getUserByUsername:async()=>window.__themeAccount, getUser:async()=>window.__themeAccount,
            updateUserTheme: async(id,theme)=>{ window.__themeAccount={...window.__themeAccount,theme}; (window.__themeSubscribers||[]).forEach(cb=>cb(window.__themeAccount)); },
            updateUser:async()=>{}, getReview:async()=>reviews[0], getBadgeEligibleReviewCounts:async()=>({iamharryghai:1}), getBadgeEligibleReviewCount:async()=>1,
            getUserMovies:async()=>[], getUserMoviesByUserId:async()=>[], getUserMovieStatus:async()=>({ watched:false, watchlist:false }),
            getUserDialogs:async()=>[], getUserPredictions:async()=>[], getUserStats:async()=>stats, getMovieInterestCounts:async()=>({}),
            subscribeToUnreadNotificationCount:(_id,cb)=>{cb(0);return()=>{};}, subscribeToNotifications:(_id,cb)=>{cb([]);return()=>{};},
            subscribeToDialogs:cb=>{cb([]);return()=>{};}, subscribeToReviews:cb=>{cb(reviews);return()=>{};},
            subscribeToUserReviews:(_id,cb)=>{cb(reviews);return()=>{};}, subscribeToUserMovies:(_id,_type,cb)=>{cb([]);return()=>{};},
            subscribeToUserStats:(_name,_id,cb)=>{cb(stats);return()=>{};}, subscribeToFollowers:(_id,cb)=>{cb(0,[],true);return()=>{};},
        };
        export const mockDb=new Proxy(methods,{get(target,key){return key in target ? target[key] : key.startsWith('subscribe') ? (...args)=>{ const cb=args.find(value=>typeof value==='function');cb?.([]);return()=>{}; } : async()=>[];}});
    ` }));
    await page.route('**/api/tmdb*', route => {
        const endpoint = new URL(route.request().url()).searchParams.get('endpoint') || '';
        return route.fulfill({ json: endpoint === '/movie/100' ? movie : endpoint === '/person/101' ? { id: 101, name: 'Shah Rukh Khan', biography: 'An actor loved around the world.', profile_path: null, known_for_department: 'Acting', combined_credits: { cast: [movie], crew: [] } } : { results: [movie], total_pages: 1, total_results: 1 } });
    });
    await page.route('**/services/experienceService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const getTheatricalWeek=()=>({weekStart:'2026-10-02',weekEnd:'2026-10-08'});
        export const formatTheatricalWeekRange=()=> 'Oct 2–8, 2026';
        export const getWeeklyExperienceCatalog=async()=>{ if(window.__holdThemeExperience) await new Promise(resolve=>window.__releaseThemeExperience=resolve); return {weekStart:'2026-10-02',weekEnd:'2026-10-08',movies:[${JSON.stringify(weekly)}]}; };
        export const getWeeklyExperienceMovie=async()=>(${JSON.stringify(weekly)}); export const getMovieExperience=async()=>null;
    ` }));
    await page.route('**/api/leaderboard*', route => route.fulfill({ json: {
        contestId: 'launch-2026', startsAt: '2026-10-30T18:30:00.000Z', endsAt: '2026-12-10T18:30:00.000Z', state: 'upcoming', updatedAt: '2026-10-03T00:00:00Z', participants: 0, entries: [], member: null,
    } }));
    await page.route('**/services/leaderboardApprovalService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: 'export const fetchLeaderboardApprovalQueue=async()=>({reviews:[],total:0,pending:0}); export const setLeaderboardReviewApproval=async()=>{};' }));
}

async function assertWhite(page: Page, navigation = true) {
    await expect(page.locator('html')).toHaveClass(/light/);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const canvas = page.locator('.app-shell');
    await expect(canvas).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    if (navigation) await expect(nav.locator(':scope > div')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
    await expect(page.getByRole('heading', { name: /Something went wrong|That scene didn’t load/ })).toHaveCount(0);
}

test('profile theme switch updates every primary page and persists after reload', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await setup(page, 'dark'); await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/profile');
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
    await page.getByRole('button', { name: 'Light', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/light/);
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('[data-modal-scroll]').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.getByRole('button', { name: 'Close profile settings' }).click();
    for (const name of ['Home', 'Popular', 'Notifications', 'Profile']) {
        await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name, exact: true }).click();
        await assertWhite(page);
        if (name === 'Home') {
            await expect(page.locator('.filmee-home')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
            await expect(page.locator('.home-chapter-identity .text-foreground').first()).toHaveCSS('color', 'rgb(27, 25, 32)');
            await page.screenshot({ path: testInfo.outputPath('light-home.png'), fullPage: true });
        }
        if (name === 'Popular') {
            await expect(page.locator('.filmee-popular')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
            await page.getByRole('button', { name: 'Upcoming', exact: true }).click();
            await expect(page.locator('.popular-film-name').first()).toBeVisible();
            await page.screenshot({ path: testInfo.outputPath('light-popular.png'), fullPage: true });
        }
    }
    await page.reload(); await assertWhite(page);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#ffffff');
    await expect(page.getByRole('region', { name: 'Harry Ghai', exact: true }).locator('..')).toHaveCSS('opacity', '1');
    await expect(page.getByRole('heading', { name: 'Harry Ghai', exact: true })).toHaveCSS('color', 'rgb(27, 25, 32)');
    await page.screenshot({ path: testInfo.outputPath('light-profile.png'), fullPage: true });
});

test('secondary pages, loading surfaces and details stay light on a dark device', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await setup(page); await page.emulateMedia({ colorScheme: 'dark' });
    for (const route of ['/experience', '/experience/library', '/movie/100/experience', '/leaderboard', '/leaderboard/approval', '/search?q=King', '/movie/100', '/person/101', '/review/theme-review', '/review', '/compose']) {
        await page.goto(route); await assertWhite(page, !route.startsWith('/review') && route !== '/compose');
        const headings: Record<string, string | RegExp> = { '/experience/library': 'Cinephile Library', '/movie/100/experience': 'King', '/leaderboard': /The spotlight/, '/leaderboard/approval': 'Review approvals', '/search?q=King': 'Search results', '/movie/100': 'King', '/person/101': 'Shah Rukh Khan' };
        if (headings[route]) await expect(page.getByRole('heading', { name: headings[route], exact: true }).first().or(page.locator('header').getByText(headings[route], { exact: true })).first()).toBeVisible();
        if (route === '/review') {
            const editor = page.getByRole('textbox', { name: 'Review text' });
            await expect(editor).toBeVisible();
            await editor.fill('My review in light mode.');
            await expect(editor).toHaveCSS('color', 'rgb(27, 25, 32)');
            await page.screenshot({ path: testInfo.outputPath('light-review-composer.png') });
        }
        if (route === '/compose') {
            await expect(page.getByRole('dialog').getByRole('heading', { name: 'Create', exact: true })).toBeVisible();
            await expect(page.getByRole('dialog').locator('[data-modal-scroll]').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
        }
        if (route === '/leaderboard') {
            await expect(page.locator('.leaderboard-page')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
            await page.screenshot({ path: testInfo.outputPath('light-leaderboard.png'), fullPage: true });
        }
        if (route === '/experience') {
            await expect(page.getByRole('heading', { name: 'This week in theaters' })).toBeVisible();
            await page.screenshot({ path: testInfo.outputPath('light-experience.png'), fullPage: true });
        }
        if (route === '/review/theme-review') await expect(page.getByText('A film worth talking about.').first()).toBeVisible();
    }
});

test('light dialogs retain readable text and dark mode can be restored', async ({ page }) => {
    test.setTimeout(60_000);
    await setup(page); await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/home'); await assertWhite(page);
    await page.getByRole('button', { name: 'Share review card', exact: true }).first().click();
    const sheet=page.locator('.review-share-sheet');
    await expect(sheet).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(sheet.getByRole('heading', { name: 'Share this review' })).toHaveCSS('color', 'rgb(27, 25, 32)');
    await page.getByRole('button', { name: 'Close share options' }).click();
    await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Profile', exact: true }).click();
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
    await page.emulateMedia({ colorScheme: 'light' });
    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await page.getByRole('button', { name: 'Close profile settings' }).click();
    await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.locator('.filmee-home')).toHaveCSS('background-color', 'rgb(8, 8, 10)');
    await expect(page.getByRole('navigation', { name: 'Primary navigation' }).locator(':scope > div')).toHaveCSS('background-color', 'rgb(10, 9, 12)');
    await page.reload(); await expect(page.locator('html')).toHaveClass(/dark/);
});

// The visual viewport and OS theme must not wash out loading feedback.
test('narrow light screens have visible skeletons, presentation sheets and search suggestions', async ({ page }, testInfo) => {
    await setup(page); await page.setViewportSize({ width: 320, height: 740 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.addInitScript(() => { (window as any).__holdThemeExperience = true; });
    await page.goto('/experience'); await assertWhite(page);
    const loading = page.getByLabel("Loading this week's presentation guide");
    await expect(loading).toBeVisible();
    await expect(loading.locator('.animate-pulse').first()).toHaveCSS('background-color', 'rgb(236, 235, 240)');
    await page.evaluate(() => (window as any).__releaseThemeExperience());
    await page.getByRole('button', { name: 'View presentation details for King' }).click();
    await expect(page.getByRole('dialog').getByText('Dolby Atmos', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'King', exact: true })).toHaveCSS('color', 'rgb(27, 25, 32)');
    await page.screenshot({path:testInfo.outputPath('light-experience-sheet.png')});
    await page.getByRole('button', { name: 'Close presentation details' }).click();
    await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.getByText('The marquee is updating.')).toHaveCSS('color', 'rgb(27, 25, 32)');
    await page.getByRole('button', { name: 'Search titles or people' }).click();
    await page.getByRole('combobox', { name: 'Search titles and actors, or type at sign before a member' }).fill('King');
    await expect(page.getByRole('listbox', { name: 'Search suggestions' })).toBeVisible();
    await expect(page.getByRole('listbox', { name: 'Search suggestions' })).toHaveCSS('background-color', 'rgb(250, 249, 252)');
    await expect(page.getByRole('listbox', { name: 'Search suggestions' }).getByRole('option').first().locator('.text-foreground')).toHaveCSS('color', 'rgb(27, 25, 32)');
    await assertWhite(page);
});
