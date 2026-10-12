import { expect, test } from '@playwright/test';

for (const width of [320, 393, 430]) {
    for (const theme of ['dark', 'light']) {
        test(`${theme} ${width}px: compact reply keeps identity inline, year and actions`, async ({ page }, info) => {
            await page.setViewportSize({ width, height: 852 });
            await page.clock.install({ time: new Date('2026-10-12T12:00:00Z') });
            await page.route('https://**/*', route => route.abort());
            await page.goto(`/tests/e2e/fixtures/reply-spacing.html?${theme}`);
            const reply = page.getByRole('article', { name: 'Reply by Tabish', exact: true });
            await expect(reply.locator('time')).toHaveText(/Dec.*24.*2025|24.*Dec.*2025/);
            const geometry = await reply.evaluate(element => {
                const author = element.querySelector('.review-comment-author')!;
                const name = author.firstElementChild!.getBoundingClientRect();
                const metadata = author.lastElementChild!.getBoundingClientRect();
                const text = element.querySelector('.review-comment-text')!.getBoundingClientRect();
                const actions = element.querySelector('.review-comment-actions')!.getBoundingClientRect();
                return { nameTop: name.top, metadataTop: metadata.top, textLeft: text.left, actionLeft: actions.left, gap: actions.top - text.bottom, height: element.getBoundingClientRect().height };
            });
            expect(Math.abs(geometry.nameTop - geometry.metadataTop)).toBeLessThan(4);
            expect(geometry.textLeft).toBe(geometry.actionLeft);
            expect(geometry.gap).toBeLessThanOrEqual(1);
            expect(geometry.height).toBeLessThan(120);
            for (const button of await reply.getByRole('button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            await reply.screenshot({ path: info.outputPath(`reply-${theme}-${width}.png`) });
            await reply.getByRole('button', { name: 'Reply to Tabish' }).click();
            await expect(page.getByRole('status')).toHaveText('Reply selected: Tabish');
            await reply.getByRole('button', { name: "Like Tabish's comment. 0 likes" }).click();
            await expect(reply.getByRole('button', { name: "Unlike Tabish's comment. 1 likes" })).toHaveAttribute('aria-pressed', 'true');
            await page.getByRole('button', { name: 'Show 1 more reply' }).click();
            await expect(page.getByText('An expanded reply')).toBeVisible();
            const owned = page.getByRole('article', { name: 'Reply by A Very Long Display Name That Still Fits Safely' });
            await expect(owned).toContainText('The next line stays aligned with the first.');
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        });
    }
}
