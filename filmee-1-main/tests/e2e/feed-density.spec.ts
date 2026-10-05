import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    // Keep component verification independent of image CDNs and Firebase.
    await page.route('https://**/*', route => route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="96"><rect width="64" height="96" fill="#24212d"/></svg>' })
        : route.abort());
});

test('Home film strip stays compact and advances without moving the community feed', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
    const carousel = page.getByRole('region', { name: 'Trending movies' });
    await expect(carousel).toBeVisible();
    expect((await carousel.boundingBox())!.height).toBe(88);
    const heading = page.getByRole('heading', { name: 'From your community' });
    const before = (await heading.boundingBox())!.y;
    expect(before).toBeLessThan(240);
    await carousel.getByRole('button', { name: 'Open Inception' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(carousel.getByRole('button', { name: 'Open Interstellar' })).toBeVisible();
    expect((await heading.boundingBox())!.y).toBeCloseTo(before, 0);
});

for (const width of [360, 375, 390, 393, 430]) {
    test(`feed content and touch targets fit ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 852 });
        await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
        const post = page.getByRole('article', { name: 'Review by Harry Ghai' });
        await expect(post).toBeVisible();
        const body = post.locator('.home-chapter-opinion');
        const metrics = await body.evaluate(element => ({
            rect: element.getBoundingClientRect().toJSON(),
            fontSize: parseFloat(getComputedStyle(element).fontSize),
            lineHeight: parseFloat(getComputedStyle(element).lineHeight),
            viewport: document.documentElement.clientWidth,
            documentWidth: document.documentElement.scrollWidth,
        }));
        expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewport + 1);
        expect(metrics.rect.left).toBeCloseTo(24, 0);
        expect(metrics.rect.right).toBeCloseTo(metrics.viewport - 24, 0);
        expect(metrics.fontSize).toBeCloseTo(15, 1);
        expect(metrics.lineHeight / metrics.fontSize).toBeGreaterThanOrEqual(1.4);

        const artwork = await post.locator('.home-chapter-art').boundingBox();
        expect(artwork!.height).toBeGreaterThanOrEqual(110);
        expect(artwork!.height).toBeLessThanOrEqual(145);
        const avatarTarget = await post.locator('.home-chapter-avatar').boundingBox();
        expect(avatarTarget!.height).toBeGreaterThanOrEqual(44);
        expect(avatarTarget!.width).toBeGreaterThanOrEqual(44);

        for (const button of await post.locator('.home-chapter-actions button').all()) {
            const rect = await button.boundingBox();
            expect(rect!.height).toBeGreaterThanOrEqual(44);
            expect(rect!.width).toBeGreaterThanOrEqual(44);
        }
        const longPost = page.getByRole('article', { name: 'Review by An exceptionally long cinephile display name' });
        await longPost.scrollIntoViewIfNeeded();
        await expect(longPost.getByRole('heading', { name: 'Everything Everywhere All at Once' })).toBeVisible();
        const longTitle = await longPost.locator('.home-chapter-title').boundingBox();
        expect(longTitle!.height).toBeGreaterThan(20);
        expect(longTitle!.height).toBeLessThan(50);
        expect(longTitle!.width).toBeLessThan(width - 100);
        await expect(longPost.getByRole('button', { name: 'Show more' })).toBeVisible();
        const collapsed = await longPost.locator('.feed-expandable > span').boundingBox();
        expect(collapsed!.height).toBeLessThanOrEqual(metrics.lineHeight * 6 + 1);
        await page.screenshot({ path: test.info().outputPath(`feed-${width}.png`), fullPage: true });
    });
}

test('expansion, likes, replies, and context taps remain independent', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
    const post = page.getByRole('article', { name: 'Review by Harry Ghai' });
    await post.getByRole('button', { name: 'Like. 38 likes' }).click();
    await expect(post.getByRole('button', { name: 'Unlike. 39 likes' })).toHaveAttribute('aria-pressed', 'true');
    await post.getByRole('button', { name: 'Reply. 12 replies' }).click();
    await expect(page.locator('#fixture-status')).toHaveText('Reply to Harry Ghai');
    await post.getByRole('heading', { name: 'Avengers: Endgame' }).click();
    await expect(page.locator('#fixture-status')).toHaveText('Movie: Avengers: Endgame');
    await post.getByText('@iamharryghai').click();
    await expect(page.locator('#fixture-status')).toHaveText('Profile: iamharryghai');
    await post.locator('.home-chapter-opinion').click();
    await expect(page.locator('#fixture-status')).toHaveText('Discussion: sample-endgame');

    const longPost = page.getByRole('article', { name: 'Review by An exceptionally long cinephile display name' });
    await longPost.getByRole('button', { name: 'Show more' }).click();
    await expect(longPost.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(async () => (await longPost.locator('.feed-expandable > span').boundingBox())!.height).toBeGreaterThan(200);
    await expect(page.locator('#fixture-status')).toHaveText('Discussion: sample-endgame');
    await longPost.getByRole('button', { name: 'Show less' }).click();
    await expect.poll(async () => (await longPost.locator('.feed-expandable > span').boundingBox())!.height).toBeLessThanOrEqual(153);
});

test('Home has the community heading without the removed composer or Following label', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/feed.html');
    await expect(page.getByRole('heading', { name: 'From your community' })).toBeVisible();
    await expect(page.locator('.home-watch-composer')).toHaveCount(0);
    await expect(page.locator('.home-stream-heading')).not.toContainText('Following');
});

test('double-tapping artwork likes once, animates, and never opens the movie or unlikes', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html');
    const post = page.getByRole('article', { name: 'Review by Harry Ghai' });
    const artwork = post.getByRole('button', { name: 'Open Avengers: Endgame' });
    await artwork.dblclick({ delay: 80 });
    await expect(post.locator('[data-like-burst]')).toBeVisible();
    await expect(post.getByRole('button', { name: 'Unlike. 39 likes' })).toHaveAttribute('aria-pressed', 'true');
    await expect(post.getByRole('button', { name: 'Unlike. 39 likes' })).toHaveAttribute('aria-busy', 'false');
    await artwork.dblclick({ delay: 80 });
    await expect(post.locator('[data-like-burst]')).toBeVisible();
    await expect(post.locator('[data-like-burst]')).toHaveCount(0);
    await expect(post.getByRole('button', { name: 'Unlike. 39 likes' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#fixture-status')).toBeEmpty();
});

test('one review opinion tap opens the discussion while keyboard movie activation stays immediate', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/feed.html');
    const post = page.getByRole('article', { name: 'Review by Harry Ghai' });
    await post.locator('.home-chapter-opinion').click();
    await expect(page.locator('#fixture-status')).toHaveText('Discussion: sample-endgame');
    await expect(post.getByRole('button', { name: 'Like. 38 likes' })).toHaveAttribute('aria-pressed', 'false');
    await post.getByRole('button', { name: 'Open Avengers: Endgame' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#fixture-status')).toHaveText('Movie: Avengers: Endgame');
});

for (const variant of ['home', 'default']) for (const interval of [80, 600]) {
    test(`${variant} review and dialog text accept ${interval}ms double taps without navigating`, async ({ page, isMobile }) => {
        await page.clock.install({ time: new Date('2026-10-05T12:00:00Z') });
        await page.clock.pauseAt(new Date('2026-10-05T12:00:01Z'));
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(`/tests/e2e/fixtures/feed.html${variant === 'default' ? '?default-feed' : ''}`);
        for (const [name, count] of [['Review by Harry Ghai', 39], ['Dialog by Nina', 12]] as const) {
            const post = page.getByRole('article', { name });
            const text = post.locator('.feed-expandable .whitespace-pre-wrap').first();
            await text.scrollIntoViewIfNeeded();
            await page.clock.runFor(32);
            const box = (await text.boundingBox())!;
            const tap = () => isMobile
                ? page.touchscreen.tap(box.x + 30, box.y + 8)
                : page.mouse.click(box.x + 30, box.y + 8);
            await tap();
            await page.clock.runFor(interval);
            await expect(page.locator('#fixture-status')).toBeEmpty();
            await tap();
            await page.clock.runFor(800);
            await expect(post.getByRole('button', { name: `Unlike. ${count} likes` })).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('#fixture-status')).toBeEmpty();
            // Repeating the gesture must never toggle the like off.
            await tap();
            await page.clock.runFor(interval);
            await tap();
            await page.clock.runFor(800);
            await expect(post.getByRole('button', { name: `Unlike. ${count} likes` })).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('#fixture-status')).toBeEmpty();
        }
    });
}

test('comfortable touchscreen double taps like without opening movie or profile', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'A touchscreen is required for this check.');
    // Keep the intended human tap interval independent of browser-protocol
    // latency, which can exceed the gesture window on busy WebKit workers.
    await page.clock.install({ time: new Date('2026-10-04T12:00:00Z') });
    await page.clock.pauseAt(new Date('2026-10-04T12:00:01Z'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/tests/e2e/fixtures/feed.html');
    const post = page.getByRole('article', { name: 'Review by Harry Ghai' });
    const art = post.getByRole('button', { name: 'Open Avengers: Endgame' });
    await art.scrollIntoViewIfNeeded();
    const box = (await art.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.clock.runFor(320);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.clock.runFor(400);
    await expect(post.getByRole('button', { name: 'Unlike. 39 likes' })).toHaveAttribute('aria-pressed', 'true');
    await expect(post.locator('[data-like-burst]')).toHaveCount(0);
    await expect(page.locator('#fixture-status')).toBeEmpty();

    const secondPost = page.getByRole('article', { name: 'Review by Avery Stone' });
    const profile = secondPost.getByRole('button', { name: "View Avery Stone's profile" });
    // Center the target above the fixed bottom navigation before raw taps.
    await profile.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.clock.runFor(32);
    const profileBox = (await profile.boundingBox())!;
    await page.touchscreen.tap(profileBox.x + profileBox.width / 2, profileBox.y + profileBox.height / 2);
    await page.clock.runFor(320);
    await page.touchscreen.tap(profileBox.x + profileBox.width / 2, profileBox.y + profileBox.height / 2);
    await page.clock.runFor(400);
    await expect(secondPost.getByRole('button', { name: 'Unlike. 19 likes' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#fixture-status')).toBeEmpty();
});

test('all four verdicts retain distinct colour and readable surfaces on bright artwork', async ({ page }) => {
    await page.route('https://**/*', route => route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="96"><rect width="64" height="96" fill="white"/></svg>' })
        : route.abort());
    await page.goto('/tests/e2e/fixtures/feed.html?verdicts');
    const verdicts = page.locator('[data-verdict-variant="feed"]');
    await expect(verdicts).toHaveText(['Terrible', 'One-time watch', 'Recommended', 'This is cinema']);
    const styles = await verdicts.evaluateAll(elements => elements.map(element => {
        const style = getComputedStyle(element);
        return { colour: style.color, background: style.backgroundColor, border: style.borderColor };
    }));
    expect(new Set(styles.map(style => style.colour)).size).toBe(4);
    styles.forEach(style => {
        expect(style.background).not.toBe('rgba(0, 0, 0, 0)');
        expect(style.border).not.toBe('rgba(0, 0, 0, 0)');
    });
    await page.screenshot({ path: test.info().outputPath('all-verdicts-bright-art.png'), fullPage: true });
});

test('review artwork labels stay legible and Dialog labels sit beside usernames', async ({ page }) => {
    await page.route('https://**/*', route => route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="white"/></svg>' })
        : route.abort());
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });

    for (const name of ['Review by Harry Ghai']) {
        const post = page.getByRole('article', { name });
        await post.scrollIntoViewIfNeeded();
        const artwork = (await post.locator('.home-chapter-art').boundingBox())!;
        const label = post.locator('.home-chapter-format');
        const labelBox = (await label.boundingBox())!;
        const style = await label.evaluate(element => {
            const computed = getComputedStyle(element);
            return {
                background: computed.backgroundColor,
                border: computed.borderColor,
                shadow: computed.boxShadow,
                textShadow: computed.textShadow,
            };
        });
        const rightInset = (artwork.x + artwork.width) - (labelBox.x + labelBox.width);
        expect(rightInset).toBeLessThan(14);
        expect(rightInset).toBeGreaterThan(4);
        expect(style.background).not.toBe('rgba(0, 0, 0, 0)');
        expect(style.border).not.toBe('rgba(0, 0, 0, 0)');
        expect(style.shadow).not.toBe('none');
        expect(style.textShadow).not.toBe('none');
    }

    await expect(page.getByRole('article', { name: 'Review by Harry Ghai' }).locator('.home-chapter-format')).toHaveText('Review');
    for (const width of [320, 393]) {
        await page.setViewportSize({ width, height: 852 });
        for (const theme of ['dark', 'light']) {
            await page.evaluate(theme => { document.documentElement.className = theme; }, theme);
            for (const name of ['Dialog by Sam', 'Dialog by Nina']) {
                const post = page.getByRole('article', { name });
                await post.scrollIntoViewIfNeeded();
                const metadata = post.locator('.home-chapter-metadata');
                const label = metadata.locator('.feed-dialog-label');
                await expect(label).toHaveText('DIALOG');
                await expect(label).toHaveCSS('color', 'rgb(255, 255, 255)');
                await expect(label).toHaveCSS('animation-name', 'filmee-dialog-glow');
                const peakGlow = await label.evaluate(element => {
                    element.getAnimations().forEach(animation => { animation.pause(); animation.currentTime = 2400; });
                    return getComputedStyle(element).textShadow;
                });
                const opacities = [...peakGlow.matchAll(/rgba\(255, 255, 255, ([\d.]+)\)/g)].map(match => Number(match[1]));
                expect(opacities).toHaveLength(2);
                expect(Math.max(...opacities)).toBeLessThanOrEqual(0.35);
                await expect(label.locator('svg')).toHaveCount(0);
                await expect(post.locator('.home-dialog-label, .home-chapter-format')).toHaveCount(0);
                const row = (await metadata.boundingBox())!;
                const bounds = (await label.boundingBox())!;
                expect(bounds.x + bounds.width).toBeLessThanOrEqual(row.x + row.width + 1);
                expect(bounds.y + bounds.height / 2).toBeCloseTo(row.y + row.height / 2, 0);
                expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
                if (theme === 'light') await expect(label).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
            }
        }
    }
});

test('poster-label highlight respects reduced-motion preferences', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
    const label = page.getByRole('article', { name: 'Review by Harry Ghai' }).locator('.home-chapter-format');
    await expect(label).toHaveCSS('animation-name', 'none');
    const pseudoAnimation = await label.evaluate(element => getComputedStyle(element, '::after').animationName);
    expect(pseudoAnimation).toBe('none');
    await expect(page.getByRole('article', { name: 'Dialog by Nina' }).locator('.feed-dialog-label')).toHaveCSS('animation-name', 'none');
});

for (const variant of ['home', 'default']) {
    test(`Dialog paragraph breaks survive ${variant} previews, expansion and mention links`, async ({ page }) => {
        await page.setViewportSize({ width: 393, height: 852 });
        await page.goto(`/tests/e2e/fixtures/feed.html?paragraphs${variant === 'default' ? '&default-feed' : ''}`);
        const short = page.getByRole('article', { name: 'Dialog by Nina' });
        const text = short.locator('.whitespace-pre-wrap').first();
        await expect(text).toHaveCSS('white-space', 'pre-wrap');
        const shortMore = short.getByRole('button', { name: 'Show more' });
        if (await shortMore.count()) await shortMore.click();
        const gap = await text.evaluate(element => {
            const node = element.firstChild!;
            const value = node.textContent!;
            const split = value.indexOf('\n\n');
            const before = document.createRange();
            before.setStart(node, split - 1);
            before.setEnd(node, split);
            const after = document.createRange();
            after.setStart(node, split + 2);
            after.setEnd(node, split + 3);
            return { height: after.getBoundingClientRect().top - before.getBoundingClientRect().top, lineHeight: parseFloat(getComputedStyle(element).lineHeight) };
        });
        expect(gap.height).toBeGreaterThanOrEqual(gap.lineHeight * 2 - 1);

        const long = page.getByRole('article', { name: 'Dialog by Sam' });
        const longText = long.locator('.whitespace-pre-wrap').first();
        expect(await longText.textContent()).toContain('\n\nJurassic Park (1993)');
        const more = long.getByRole('button', { name: 'Show more' });
        await expect(more).toBeVisible();
        const visibleText = long.locator('.feed-expandable > span').first();
        const collapsed = (await visibleText.boundingBox())!.height;
        await more.click();
        await expect(long.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
        await expect.poll(async () => (await visibleText.boundingBox())!.height).toBeGreaterThan(collapsed);
        expect(await longText.textContent()).toContain('\n\nThe sounds');
        await expect(long.getByRole('button', { name: 'Jurassic Park (1993)' })).toBeVisible();
        await expect(long.getByRole('button', { name: '@avery' })).toBeVisible();
        await long.getByRole('button', { name: 'Show less' }).click();
        await expect(long.getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');
        expect(await longText.textContent()).toContain('\n\nJurassic Park (1993)');
    });
}

test('posters and avatars reserve space even when images fail', async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.setViewportSize({ width: 375, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
    const post = page.getByRole('article', { name: 'Review by Harry Ghai' });
    await expect(post).toBeVisible();
    const avatar = await post.locator('.home-chapter-avatar').boundingBox();
    const poster = await post.locator('.home-chapter-poster').boundingBox();
    expect(avatar!.width).toBeGreaterThanOrEqual(37);
    expect(avatar!.height).toBeGreaterThanOrEqual(37);
    expect(poster!.width).toBeGreaterThanOrEqual(68);
    expect(poster!.height / poster!.width).toBeCloseTo(1.5, 1);
});

test('loading placeholders match the feed proportions', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html?loading', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('status', { name: 'Loading activity' })).toBeVisible();
    await expect(page.locator('.home-feed-skeleton')).toHaveCount(3);
    const poster = await page.locator('.home-feed-skeleton .home-skeleton-poster').first().boundingBox();
    expect(poster!.width).toBeGreaterThanOrEqual(68);
    expect(poster!.height / poster!.width).toBeCloseTo(1.5, 1);
});

test('reviews and dialogs keep action columns aligned with close counters', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
    let reviewActionPositions: number[] = [];
    for (const name of ['Review by Harry Ghai', 'Dialog by Sam']) {
        const post = page.getByRole('article', { name });
        await post.scrollIntoViewIfNeeded();
        const actions = post.locator('.home-chapter-actions button');
        await expect(actions).toHaveCount(4);
        const layout = await actions.evaluateAll(elements => elements.map(element => {
            const rect = element.getBoundingClientRect();
            const icon = element.querySelector('svg')!.getBoundingClientRect();
            return { left: rect.left, right: rect.right, width: rect.width, iconLeft: icon.left };
        }));
        const gaps = layout.slice(1).map((action, index) => action.left - layout[index].right);
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
        layout.forEach(action => expect(action.width).toBeGreaterThanOrEqual(44));
        const actionPositions = layout.map(action => action.left);
        if (name.startsWith('Review')) reviewActionPositions = actionPositions;
        else actionPositions.forEach((position, index) => expect(position).toBeCloseTo(reviewActionPositions[index], 0));
    }
});
