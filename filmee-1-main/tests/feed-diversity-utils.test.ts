import { describe, expect, it } from 'vitest';
import { applyFeedDiversity, dedupeCanonicalFeedItems } from '../utils/feedDiversityUtils';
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
});
