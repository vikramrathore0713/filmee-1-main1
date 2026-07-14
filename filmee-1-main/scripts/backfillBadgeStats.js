import { createRequire } from 'node:module';

const requireFromFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
const admin = requireFromFunctions('firebase-admin');

const PAGE_SIZE = 500;
const MAX_WRITES_PER_BATCH = 400;
const dryRun = process.argv.includes('--dry-run');
const userArgument = process.argv.find((argument) => argument.startsWith('--user='));
const onlyUserId = userArgument?.slice('--user='.length) || null;

if (admin.apps.length === 0) admin.initializeApp();
const db = admin.firestore();

const toDay = (value) => {
    const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
};

async function readReviews() {
    const dailyCounts = new Map();
    let cursor = null;
    let scanned = 0;

    do {
        let reviewQuery = db.collection('reviews')
            .orderBy(admin.firestore.FieldPath.documentId())
            .limit(PAGE_SIZE);
        if (cursor) reviewQuery = reviewQuery.startAfter(cursor);
        const snapshot = await reviewQuery.get();
        cursor = snapshot.docs.at(-1) || null;
        scanned += snapshot.size;

        snapshot.docs.forEach((reviewDocument) => {
            const review = reviewDocument.data();
            if (review.isRetweet || !review.userId || (onlyUserId && review.userId !== onlyUserId)) return;
            const day = toDay(reviewDocument.createTime || review.createdAt);
            if (!day) return;
            const key = `${review.userId}/${day}`;
            dailyCounts.set(key, (dailyCounts.get(key) || 0) + 1);
        });

        if (snapshot.size < PAGE_SIZE) break;
    } while (cursor);

    return { dailyCounts, scanned };
}

async function readUserIds() {
    if (onlyUserId) return [onlyUserId];
    const userIds = [];
    let cursor = null;
    do {
        let userQuery = db.collection('users')
            .orderBy(admin.firestore.FieldPath.documentId())
            .limit(PAGE_SIZE);
        if (cursor) userQuery = userQuery.startAfter(cursor);
        const snapshot = await userQuery.get();
        userIds.push(...snapshot.docs.map(document => document.id));
        cursor = snapshot.docs.at(-1) || null;
        if (snapshot.size < PAGE_SIZE) break;
    } while (cursor);
    return userIds;
}

async function commitWrites(writes) {
    if (dryRun) return;
    for (let index = 0; index < writes.length; index += MAX_WRITES_PER_BATCH) {
        const batch = db.batch();
        writes.slice(index, index + MAX_WRITES_PER_BATCH).forEach(({ ref, data }) => (
            batch.set(ref, data, { merge: true })
        ));
        await batch.commit();
    }
}

const { dailyCounts, scanned } = await readReviews();
const userIds = await readUserIds();
const eligibleByUser = new Map(userIds.map(userId => [userId, 0]));
const updatedAt = admin.firestore.FieldValue.serverTimestamp();
const writes = [];

dailyCounts.forEach((rawCount, key) => {
    const slashIndex = key.indexOf('/');
    const userId = key.slice(0, slashIndex);
    const day = key.slice(slashIndex + 1);
    const eligibleCount = Math.min(rawCount, 5);
    eligibleByUser.set(userId, (eligibleByUser.get(userId) || 0) + eligibleCount);
    writes.push({
        ref: db.collection('users').doc(userId).collection('badgeReviewDays').doc(day),
        data: { userId, day, rawCount, eligibleCount, updatedAt },
    });
});

eligibleByUser.forEach((badgeEligibleReviewCount, userId) => {
    writes.push({
        ref: db.collection('users').doc(userId),
        data: { badgeEligibleReviewCount, badgeStatsUpdatedAt: updatedAt },
    });
});

await commitWrites(writes);
console.log(JSON.stringify({
    dryRun,
    onlyUserId,
    reviewsScanned: scanned,
    usersUpdated: eligibleByUser.size,
    dailyDocumentsUpdated: dailyCounts.size,
}, null, 2));
