import { collection, doc, getDocFromServer, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../src/firebase';
import type { Review } from '../types';
import { withDeadline } from '../utils/asyncRequest';
import { getOriginalPostAuthorId } from '../utils/postOwnership';

/** Historical review copies may predate the author's photo or a later upload. */
export async function resolveReviewShareAuthor(review: Review): Promise<Review> {
    if (!navigator.onLine) return review;
    const authorId = getOriginalPostAuthorId(review);
    if (!authorId && !review.userUsername) return review;
    try {
        const read = authorId
            ? getDocFromServer(doc(db, 'users', authorId)).then(snapshot => snapshot.exists() ? snapshot.data() : null)
            : getDocs(query(collection(db, 'users'), where('username', '==', review.userUsername), limit(1)))
                .then(snapshot => snapshot.docs[0]?.data() ?? null);
        const profile = await withDeadline(read, { timeoutMs: 4_000 });
        // Preserve the review snapshot if the profile is unavailable. An explicit
        // empty photo in an existing profile means the author removed it.
        return typeof profile?.profileImageUrl === 'string'
            ? { ...review, userAvatar: profile.profileImageUrl }
            : review;
    } catch {
        return review;
    }
}
