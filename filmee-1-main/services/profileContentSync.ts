import { collection, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { auth, db } from '../src/firebase';
import type { User } from '../types';

// Serialize writes per profile so a slow earlier save cannot overwrite a newer
// photo. Superseded jobs stop before their next group of writes.
const pending = new Map<string, { token: object; done: Promise<void> }>();

export function syncProfileContent(profile: User): Promise<void> {
    const previous = pending.get(profile.id);
    const token = {};
    const actorId = auth.currentUser?.uid;
    const isCurrent = () => actorId && auth.currentUser?.uid === actorId
        && pending.get(profile.id)?.token === token;
    const done = (previous?.done ?? Promise.resolve()).then(async () => {
        if (!isCurrent()) return;
        const [dialogs, reviews, comments] = await Promise.all([
            getDocs(query(collection(db, 'dialogs'), where('username', '==', profile.username))),
            getDocs(query(collection(db, 'reviews'), where('userUsername', '==', profile.username))),
            getDocs(query(collection(db, 'comments'), where('username', '==', profile.username))),
        ]);
        const avatar = profile.profileImageUrl || '';
        const badge = profile.verificationBadge || null;
        const writes = [
            ...[...dialogs.docs, ...reviews.docs].filter(item => !item.data().isRetweet)
                .map(item => () => updateDoc(item.ref, { userAvatar: avatar, userVerificationBadge: badge })),
            ...comments.docs.map(item => () => updateDoc(item.ref, { userAvatar: avatar })),
        ];
        let failures = 0;
        for (let index = 0; index < writes.length && isCurrent(); index += 8) {
            const results = await Promise.allSettled(writes.slice(index, index + 8).map(write => write()));
            failures += results.filter(result => result.status === 'rejected').length;
        }
        if (failures) console.warn(`Profile saved, but ${failures} historical avatar update(s) could not be applied.`);
    }).catch(error => {
        // The acknowledged profile save is authoritative, even if an old post
        // is unavailable or its legacy permissions prevent denormalization.
        console.warn('Profile saved, but historical avatar updates are unavailable:', error);
    }).finally(() => {
        if (pending.get(profile.id)?.token === token) pending.delete(profile.id);
    });
    pending.set(profile.id, { token, done });
    return done;
}
