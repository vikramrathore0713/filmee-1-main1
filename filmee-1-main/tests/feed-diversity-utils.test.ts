import { describe, expect, it } from 'vitest';
import {
  anchorViewerRepostCopies,
  applyFeedDiversity,
  dedupeCanonicalFeedItems,
  isViewerOwnedRepost,
} from '../utils/feedDiversityUtils';
import type { Dialog, FeedItem } from '../types';

const dialogItem = (id: string, overrides: Partial<Dialog> = {}): FeedItem => ({
  id,
  type: 'dialog',
  payload: {
    id,
    userId: 'author-id',
    user: 'Author',
    username: 'author',
    text: id,
    createdAt: '2026-07-12T12:00:00.000Z',
    ...overrides,
  } satisfies Dialog,
});

describe('repost-aware feed diversity', () => {
  it('keeps the newest repost wrapper instead of also showing its original', () => {
    const repost = dialogItem('wrapper-id', {
      isRetweet: true,
      originalId: 'original-id',
      retweetedByUserId: 'reposter-id',
      retweetedByUsername: 'reposter',
    });
    const original = dialogItem('original-id');

    expect(dedupeCanonicalFeedItems([repost, original])).toEqual([repost]);
    expect(dedupeCanonicalFeedItems([original, repost])).toEqual([original]);
  });

  it('attributes a repost to the reposter when spacing consecutive activity', () => {
    const repost = dialogItem('wrapper-id', {
      isRetweet: true,
      originalId: 'original-id',
      retweetedByUserId: 'reposter-id',
      retweetedByUsername: 'reposter',
    });
    const reposterPost = dialogItem('reposter-post', { userId: 'reposter-id', username: 'reposter' });
    const authorPost = dialogItem('author-post');

    expect(applyFeedDiversity([repost, reposterPost, authorPost], 1)).toEqual([
      repost,
      authorPost,
      reposterPost,
    ]);
  });

  it('identifies viewer-owned wrappers by id and legacy username', () => {
    const byId = dialogItem('viewer-wrapper', {
      isRetweet: true,
      originalId: 'original-id',
      retweetedByUserId: 'viewer-id',
      retweetedByUsername: 'old-name',
    }).payload as Dialog;
    const legacy = dialogItem('legacy-wrapper', {
      isRetweet: true,
      originalId: 'original-id',
      retweetedByUsername: 'Viewer',
    }).payload as Dialog;

    expect(isViewerOwnedRepost(byId, { userId: 'viewer-id', username: 'viewer' })).toBe(true);
    expect(isViewerOwnedRepost(byId, { userId: 'someone-else', username: 'old-name' })).toBe(false);
    expect(isViewerOwnedRepost(legacy, { userId: 'viewer-id', username: ' viewer ' })).toBe(true);
  });

  it('anchors an available canonical card instead of the viewer repost wrapper', () => {
    const viewerWrapper = dialogItem('viewer-wrapper', {
      isRetweet: true,
      originalId: 'original-id',
      retweetedByUserId: 'viewer-id',
    }).payload as Dialog;
    const original = dialogItem('original-id').payload as Dialog;

    expect(anchorViewerRepostCopies([viewerWrapper, original], { userId: 'viewer-id' })).toEqual([original]);
  });

  it('retains another reposter as the anchor and preserves input order', () => {
    const viewerWrapper = dialogItem('viewer-wrapper', {
      isRetweet: true,
      originalId: 'original-id',
      retweetedByUserId: 'viewer-id',
    }).payload as Dialog;
    const otherWrapper = dialogItem('other-wrapper', {
      isRetweet: true,
      originalId: 'original-id',
      retweetedByUserId: 'other-id',
    }).payload as Dialog;
    const unrelated = dialogItem('unrelated').payload as Dialog;

    expect(anchorViewerRepostCopies(
      [viewerWrapper, otherWrapper, unrelated],
      { userId: 'viewer-id' },
    )).toEqual([otherWrapper, unrelated]);
  });

  it("retains a sole viewer wrapper and never removes another viewer's wrapper", () => {
    const viewerWrapper = dialogItem('viewer-wrapper', {
      isRetweet: true,
      originalId: 'missing-original',
      retweetedByUserId: 'viewer-id',
    }).payload as Dialog;
    const otherWrapper = dialogItem('other-wrapper', {
      isRetweet: true,
      originalId: 'other-original',
      retweetedByUserId: 'other-id',
    }).payload as Dialog;

    expect(anchorViewerRepostCopies([viewerWrapper], { userId: 'viewer-id' })).toEqual([viewerWrapper]);
    expect(anchorViewerRepostCopies([otherWrapper], { userId: 'viewer-id' })).toEqual([otherWrapper]);
  });

  it('leaves legacy duplicate viewer wrappers for canonical dedupe when no anchor is available', () => {
    const firstWrapper = dialogItem('viewer-wrapper-1', {
      isRetweet: true,
      originalId: 'missing-original',
      retweetedByUserId: 'viewer-id',
    }).payload as Dialog;
    const secondWrapper = dialogItem('viewer-wrapper-2', {
      isRetweet: true,
      originalId: 'missing-original',
      retweetedByUserId: 'viewer-id',
    }).payload as Dialog;

    expect(anchorViewerRepostCopies(
      [firstWrapper, secondWrapper],
      { userId: 'viewer-id' },
    )).toEqual([firstWrapper, secondWrapper]);
  });
});
