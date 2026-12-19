import { expect, test } from '@playwright/test';

for (const mode of ['dialog', 'page']) {
    for (const operation of ['create', 'edit', 'rejected-edit']) {
        test(`${mode} ${operation} releases the composer before a delayed server acknowledgement`, async ({ page }) => {
            await page.route('https://**/*', route => route.abort());
            await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({ contentType: 'application/javascript',
                body: `export const useAuth = () => ({user:{id:'writer'}, loading:false});` }));
            await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
                export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_BACKDROP_BASE = '';
                const user = {id:'writer', displayName:'Writer', username:'writer'};
                const hold = (review, options) => {
                    options.onQueued(review);
                    return new Promise((resolve, reject) => { window.__reviewPending = {
                        acknowledge: () => { window.__savedReview = review; resolve(review); }, reject: () => reject(new Error('permission-denied'))
                    }; });
                };
                export const mockDb = {currentUser:user, getMe:async()=>user, getReview:async()=>window.__savedReview || null,
                    addReview:(data, options)=>hold({...data,id:'new-review',userId:user.id,createdAt:new Date().toISOString()},options),
                    updateReview:(id,text,rating,backdrop,mediaType,isSpoiler,ratingMode,options)=>hold({...options.existingReview,text,rating,isSpoiler,ratingMode},options)};
            ` }));
            await page.route('**/api/tmdb*', route => route.fulfill({ json: {} }));
            await page.goto(`/tests/e2e/fixtures/review-save.html?${mode}${operation === 'create' ? '' : '&edit'}`);
            await page.getByRole('button', { name: 'Write review' }).click();
            const editor = page.getByRole('textbox', { name: 'Review text' });
            await editor.fill('My revised review');
            if (operation === 'create') await page.getByRole('radio', { name: /^Recommended:/ }).locator('..').click();
            const submit = page.getByRole('button', { name: operation === 'create' ? 'Post review' : 'Update review', exact: true });
            await submit.evaluate(element => element.addEventListener('click', () => {
                (window as any).__submitStarted = performance.now();
            }, { once: true, capture: true }));
            await submit.click();
            await expect(editor).toHaveCount(0, { timeout: 2_000 });
            const elapsedMs = await page.evaluate(() => Math.round(performance.now() - (window as any).__submitStarted));
            console.info(`${mode} ${operation}: composer released in ${elapsedMs} ms with server acknowledgement still held`);
            await expect(page.getByText(/Saving your review/)).toBeVisible();
            expect(await page.evaluate(() => Boolean((window as any).__savedReview))).toBe(false);
            if (operation === 'rejected-edit') {
                await page.evaluate(() => (window as any).__reviewPending.reject());
                await expect(page.getByText(/Review wasn’t saved/)).toBeVisible();
                await page.getByRole('button', { name: 'Reopen draft' }).click();
                await expect(page.getByRole('textbox', { name: 'Review text' })).toHaveValue('My revised review');
            } else {
                await page.evaluate(() => (window as any).__reviewPending.acknowledge());
                await expect(page.getByText(/Saving your review/)).toHaveCount(0);
                expect(await page.evaluate(() => (window as any).__savedReview.text)).toBe('My revised review');
            }
        });
    }
}
