const test = require('node:test');
const assert = require('node:assert/strict');
const { bucketDeltas, reviewBucket, updateBadgeStatsForReviewWrite } = require('./badgeStats');

test('review buckets use UTC days and exclude reposts', () => {
    assert.deepEqual(reviewBucket({ userId: 'u1', createdAt: '2026-07-13T23:59:00-04:00' }), {
        userId: 'u1',
        day: '2026-07-14',
    });
    assert.equal(reviewBucket({ userId: 'u1', createdAt: '2026-07-13T00:00:00Z', isRetweet: true }), null);
    assert.deepEqual(reviewBucket({
        userId: 'u1',
        createdAt: '1999-01-01T00:00:00Z',
        __badgeCreatedAt: { toDate: () => new Date('2026-07-15T00:00:00Z') },
    }), { userId: 'u1', day: '2026-07-15' });
});

test('unchanged eligible bucket produces no writes, while date changes produce two deltas', () => {
    const same = { userId: 'u1', createdAt: '2026-07-13T00:00:00Z' };
    assert.deepEqual(bucketDeltas(same, { ...same, text: 'edited' }), []);
    assert.deepEqual(bucketDeltas(same, { ...same, createdAt: '2026-07-14T00:00:00Z' }), [
        { userId: 'u1', day: '2026-07-13', delta: -1 },
        { userId: 'u1', day: '2026-07-14', delta: 1 },
    ]);
});

test('daily cap changes raw count without inflating the user eligible total', async () => {
    const writes = [];
    const statRef = { path: 'users/u1/badgeReviewDays/2026-07-13' };
    const userRef = {
        path: 'users/u1',
        collection: () => ({ doc: () => statRef }),
    };
    const db = {
        collection: () => ({ doc: () => userRef }),
        runTransaction: async (callback) => callback({
            get: async (ref) => ref === statRef
                ? { exists: true, data: () => ({ rawCount: 5 }) }
                : { exists: true, data: () => ({ badgeEligibleReviewCount: 5 }) },
            set: (ref, data) => writes.push({ ref, data }),
            delete: () => {},
        }),
    };

    await updateBadgeStatsForReviewWrite({
        db,
        before: null,
        after: { userId: 'u1', createdAt: '2026-07-13T12:00:00Z' },
        FieldValue: { serverTimestamp: () => 'SERVER_TIME' },
    });

    assert.equal(writes[0].data.rawCount, 6);
    assert.equal(writes[0].data.eligibleCount, 5);
    assert.equal(writes[1].data.badgeEligibleReviewCount, 5);
});

test('deleting an eligible review decrements both the day and user totals', async () => {
    const writes = [];
    const statRef = { path: 'users/u1/badgeReviewDays/2026-07-13' };
    const userRef = {
        path: 'users/u1',
        collection: () => ({ doc: () => statRef }),
    };
    const db = {
        collection: () => ({ doc: () => userRef }),
        runTransaction: async (callback) => callback({
            get: async (ref) => ref === statRef
                ? { exists: true, data: () => ({ rawCount: 5 }) }
                : { exists: true, data: () => ({ badgeEligibleReviewCount: 5 }) },
            set: (ref, data) => writes.push({ ref, data }),
            delete: () => {},
        }),
    };

    await updateBadgeStatsForReviewWrite({
        db,
        before: { userId: 'u1', createdAt: '2026-07-13T12:00:00Z' },
        after: null,
        FieldValue: { serverTimestamp: () => 'SERVER_TIME' },
    });

    assert.equal(writes[0].data.rawCount, 4);
    assert.equal(writes[0].data.eligibleCount, 4);
    assert.equal(writes[1].data.badgeEligibleReviewCount, 4);
});

test('review cleanup cannot recreate badge records for a deleted or locked account', async () => {
    for (const locked of [false, true]) {
        const writes = [];
        const bucketRef = { path: 'users/u1/badgeReviewDays/day' };
        const userRef = { path: 'users/u1', collection: () => ({ doc: () => bucketRef }) };
        const db = {
            collection: () => ({ doc: () => userRef }),
            runTransaction: async callback => callback({
                get: async ref => ref === userRef
                    ? { exists: locked, data: () => ({ accountDeletionPending: locked }) }
                    : { exists: true, data: () => ({ rawCount: 4 }) },
                set: (...args) => writes.push(args), delete: (...args) => writes.push(args),
            }),
        };
        await updateBadgeStatsForReviewWrite({ db, before: { userId: 'u1', createdAt: '2026-10-07T00:00:00Z' }, after: null, FieldValue: { serverTimestamp: () => 'SERVER_TIME' }, logger: {} });
        assert.deepEqual(writes, []);
    }
});
