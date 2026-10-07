const MAX_ELIGIBLE_REVIEWS_PER_DAY = 5;
const DAY_COLLECTION = "badgeReviewDays";

function dateFromValue(value) {
    if (!value) return null;
    if (value instanceof Date) return value;
    if (typeof value.toDate === "function") return value.toDate();
    if (typeof value === "object" && Number.isFinite(value._seconds)) {
        return new Date(value._seconds * 1_000);
    }
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
}

function reviewBucket(review) {
    if (!review || review.isRetweet === true || typeof review.userId !== "string" || !review.userId) return null;
    // Cloud Functions supplies the immutable Firestore creation time. The
    // createdAt fallback exists for the one-time legacy backfill and tests.
    const date = dateFromValue(review.__badgeCreatedAt || review.createdAt);
    if (!date || !Number.isFinite(date.getTime())) return null;
    return { userId: review.userId, day: date.toISOString().slice(0, 10) };
}

function bucketDeltas(before, after) {
    const deltas = new Map();
    const add = (bucket, delta) => {
        if (!bucket) return;
        const key = `${bucket.userId}/${bucket.day}`;
        const next = (deltas.get(key)?.delta || 0) + delta;
        if (next === 0) deltas.delete(key);
        else deltas.set(key, { ...bucket, delta: next });
    };
    add(reviewBucket(before), -1);
    add(reviewBucket(after), 1);
    return Array.from(deltas.values());
}

async function updateBadgeStatsForReviewWrite({ db, before, after, FieldValue, logger = console }) {
    const deltas = bucketDeltas(before, after);
    if (deltas.length === 0) return { bucketsUpdated: 0, usersUpdated: 0 };

    return db.runTransaction(async (transaction) => {
        const bucketRefs = deltas.map(({ userId, day }) => (
            db.collection("users").doc(userId).collection(DAY_COLLECTION).doc(day)
        ));
        const userIds = Array.from(new Set(deltas.map(({ userId }) => userId)));
        const userRefs = userIds.map(userId => db.collection("users").doc(userId));
        const [bucketSnapshots, userSnapshots] = await Promise.all([
            Promise.all(bucketRefs.map(ref => transaction.get(ref))),
            Promise.all(userRefs.map(ref => transaction.get(ref))),
        ]);

        const userEligibleDeltas = new Map(userIds.map(userId => [userId, 0]));
        const updatedAt = FieldValue.serverTimestamp();

        deltas.forEach(({ userId, day, delta }, index) => {
            const userSnapshot = userSnapshots[userIds.indexOf(userId)];
            if (!userSnapshot.exists || userSnapshot.data()?.accountDeletionPending) return;
            const snapshot = bucketSnapshots[index];
            const rawBefore = Math.max(0, Math.floor(Number(snapshot.data()?.rawCount) || 0));
            const rawAfter = Math.max(0, rawBefore + delta);
            const eligibleBefore = Math.min(rawBefore, MAX_ELIGIBLE_REVIEWS_PER_DAY);
            const eligibleAfter = Math.min(rawAfter, MAX_ELIGIBLE_REVIEWS_PER_DAY);
            userEligibleDeltas.set(userId, (userEligibleDeltas.get(userId) || 0) + eligibleAfter - eligibleBefore);

            if (rawAfter === 0) {
                transaction.delete(bucketRefs[index]);
            } else {
                transaction.set(bucketRefs[index], {
                    userId,
                    day,
                    rawCount: rawAfter,
                    eligibleCount: eligibleAfter,
                    updatedAt,
                }, { merge: true });
            }
        });

        let usersUpdated = 0;
        userSnapshots.forEach((snapshot, index) => {
            if (!snapshot.exists || snapshot.data()?.accountDeletionPending) {
                logger.warn?.("Badge counter user is missing", { userId: userIds[index] });
                return;
            }
            const current = Math.max(0, Math.floor(Number(snapshot.data()?.badgeEligibleReviewCount) || 0));
            const next = Math.max(0, current + (userEligibleDeltas.get(userIds[index]) || 0));
            transaction.set(userRefs[index], {
                badgeEligibleReviewCount: next,
                badgeStatsUpdatedAt: updatedAt,
            }, { merge: true });
            usersUpdated += 1;
        });

        return { bucketsUpdated: deltas.length, usersUpdated };
    });
}

module.exports = {
    DAY_COLLECTION,
    MAX_ELIGIBLE_REVIEWS_PER_DAY,
    bucketDeltas,
    reviewBucket,
    updateBadgeStatsForReviewWrite,
};
