import { describe, expect, it } from 'vitest';
import { getConfirmedMissingHomePosts, getHomePostId, getNewHomePosts, withoutDeletedHomePosts, withoutMissingHomePosts } from '../utils/homeFeedReconciliation';

const post = (id: string, minute: number) => ({ id, createdAt: new Date(Date.UTC(2026, 9, 2, 12, minute)).toISOString() });

describe('Home deletion reconciliation', () => {
    it('removes a missing in-window row while retaining rows evicted below a full query boundary', () => {
        const newest = post('newest', 5), removed = post('removed', 4), oldest = post('evicted', 1);
        const next = [post('incoming', 6), newest, post('boundary', 3)];
        expect(getConfirmedMissingHomePosts([newest, removed, oldest], next, next.at(-1)!, true)).toEqual([removed]);
        expect(getConfirmedMissingHomePosts([newest, removed, oldest], next, next.at(-1)!, false)).toEqual([removed, oldest]);
    });

    it('uses the raw query boundary and removes wrappers only when their original was removed', () => {
        const original = post('original', 4);
        const wrapper = { ...post('wrapper', 5), isRetweet: true, originalId: original.id };
        const otherWrapper = { ...wrapper, id: 'another-wrapper' };
        expect(withoutMissingHomePosts([original, wrapper, otherWrapper], [wrapper])).toEqual([original, otherWrapper]);
        expect(withoutMissingHomePosts([original, wrapper, otherWrapper], [original])).toEqual([]);
        expect(getConfirmedMissingHomePosts([wrapper], [], post('raw-boundary', 1), true)).toEqual([wrapper]);
    });
    it('removes the original and every repost without affecting unrelated IDs', () => {
        const rows = [post('review', 0), { ...post('repost-a', 1), isRetweet: true, originalId: 'review' },
            { ...post('repost-b', 2), isRetweet: true, originalId: 'review' }, post('other', 3)];
        expect(getHomePostId(rows[1])).toBe('review');
        expect(withoutDeletedHomePosts(rows, new Set(['review'])).map(row => row.id)).toEqual(['other']);
    });

    it('never counts old live-window backfill after deletion as a new post', () => {
        const previous = [post('newest', 4), post('deleted', 3), post('older', 2)];
        expect(getNewHomePosts(previous, [previous[0], previous[2], post('backfill', 1)])).toEqual([]);
    });

    it('still detects genuinely new rows even when the same snapshot backfills a deletion', () => {
        const previous = [post('newest', 4), post('deleted', 3), post('older', 2)];
        const incoming = [post('fresh', 5), previous[0], post('backfill', 1)];
        expect(getNewHomePosts(previous, incoming).map(row => row.id)).toEqual(['fresh']);
    });

    it('preserves new rows with the same timestamp and excludes changed existing rows', () => {
        const previous = [post('existing', 4)];
        expect(getNewHomePosts(previous, [post('same-time', 4), { ...previous[0], text: 'edited' }]).map(row => row.id)).toEqual(['same-time']);
    });
    it('retains the newest seen watermark when deleting the final visible row', () => {
        const removed = post('deleted-last-row', 4);
        expect(getNewHomePosts([], [post('older-backfill', 1)], removed.createdAt)).toEqual([]);
        expect(getNewHomePosts([], [post('genuine-new', 5)], removed.createdAt).map(row => row.id)).toEqual(['genuine-new']);
    });

});
