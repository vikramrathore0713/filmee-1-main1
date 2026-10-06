import { describe, expect, it, vi } from 'vitest';
import type { Dialog } from '../types';
import { getRepostActivityUpdates, publishRepostActivity, reconcileRepostActivity, subscribeToRepostActivity, withoutUnrepostedViewerCopies, type RepostActivityUpdate } from '../utils/postActivityEvents';

const viewer = { userId: 'event-member', username: 'member' };
const original = { id: 'target', userId: 'author', createdAt: '2026-10-01T00:00:00.000Z', repostedBy: ['event-member', 'other'], reposts: 2 } as Dialog;
const own = { ...original, id: 'target_member', isRetweet: true, originalId: original.id, retweetedByUserId: viewer.userId };
const other = { ...own, id: 'target_other', retweetedByUserId: 'other' };
const update: RepostActivityUpdate = { collection: 'dialogs', userId: viewer.userId, username: viewer.username,
    originalId: original.id, enabled: false, changedAt: '2026-10-06T00:00:00.000Z', repostedBy: ['other'], repost: null };

describe('committed repost activity', () => {
    it('clears only the viewer wrapper across late page reads, preserving originals and other reposters', () => {
        const updates = new Map([[original.id, update]]);
        const result = reconcileRepostActivity([original, own, other], updates, viewer);
        expect(result.map(post => post.id)).toEqual(['target', 'target_other']);
        expect(result.every(post => post.repostedBy?.join() === 'event-member,other' && post.reposts === 2)).toBe(true);
        expect(original.repostedBy).toEqual(['event-member', 'other']);
    });

    it('does not remove a newly created repost after the undo timestamp', () => {
        const later = { ...own, createdAt: '2026-10-07T00:00:00.000Z' };
        expect(reconcileRepostActivity([later], new Map([[original.id, update]]), viewer)).toEqual([later]);
    });

    it('lets authoritative later engagement changes converge after a local add', () => {
        const remoteUndo = { ...original, repostedBy: ['other'], reposts: 1 };
        expect(reconcileRepostActivity([remoteUndo], new Map([[original.id, { ...update, enabled: true, repost: own }]]), viewer)).toEqual([remoteUndo]);
    });

    it('ignores a late update from an account that has since signed out', () => {
        const differentViewer = { userId:'other', username:'another' };
        expect(reconcileRepostActivity([original, own, other], new Map([[original.id, update]]), differentViewer)).toEqual([original, own, other]);
    });

    it('retains successful updates for remounts and scopes them to account and collection', () => {
        const listener = vi.fn();
        const stop = subscribeToRepostActivity(listener);
        publishRepostActivity(update);
        expect(listener).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(update));
        expect(getRepostActivityUpdates(viewer.userId, 'dialogs').get(original.id)).toEqual(expect.objectContaining(update));
        expect(getRepostActivityUpdates('different-account', 'dialogs').size).toBe(0);
        expect(getRepostActivityUpdates(viewer.userId, 'reviews').size).toBe(0);
        stop();
        publishRepostActivity({ ...update, enabled: true, repost: own });
        expect(listener).toHaveBeenCalledTimes(1);
        expect(getRepostActivityUpdates(viewer.userId, 'dialogs').get(original.id)?.enabled).toBe(true);
        const updates = getRepostActivityUpdates(viewer.userId, 'dialogs');
        expect(reconcileRepostActivity([own, { ...own, id: 'new-copy', createdAt: '2026-10-07T00:00:00.000Z' }], updates, viewer).map(post => post.id)).toEqual(['new-copy']);
    });

    it('uses authoritative original membership to prune only the viewer paged copy', () => {
        const remoteUndo = { ...original, repostedBy: ['other'], reposts: 1 };
        expect(withoutUnrepostedViewerCopies([original, own, other], [remoteUndo], viewer).map(post => post.id)).toEqual(['target', 'target_other']);
    });
});
