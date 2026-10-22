import { collection, doc, getDocs, query, runTransaction, where } from 'firebase/firestore';
import { auth, db } from '../src/firebase';
import { authSessionService } from './authSessionService';
import type { User } from '../types';

export interface GoogleProfileInput {
  displayName: string;
  username: string;
  photo?: Blob;
  removePhoto?: boolean;
}
const failure = (code: string) => Object.assign(new Error('Could not save your profile.'), { code });

export async function completeGoogleProfile(input: GoogleProfileInput): Promise<User> {
  const account = auth.currentUser;
  if (!account) throw failure('auth/unauthenticated');
  const assertCurrent = () => { if (auth.currentUser !== account) throw failure('auth/session-changed'); };
  const displayName = input.displayName.trim();
  const username = input.username.trim().replace(/^@/, '').toLowerCase();
  if (!displayName || displayName.length > 60) throw failure('profile/invalid-name');
  if (!/^[a-z0-9_]{3,30}$/.test(username)) throw failure('profile/invalid-username');
  const matches = await getDocs(query(collection(db, 'users'), where('username', '==', username)));
  assertCurrent();
  if (matches.docs.some(profile => profile.id !== account.uid)) throw failure('signup/username-taken');
  let photo: string | undefined = input.removePhoto ? '' : undefined;
  if (input.photo) {
    const { uploadSparkImage } = await import('./sparkMediaService');
    assertCurrent();
    photo = await uploadSparkImage(new File([input.photo], 'profile.jpg', { type: input.photo.type || 'image/jpeg' }), `profile_images/${account.uid}.jpg`);
    assertCurrent();
  }
  const reference = doc(db, 'users', account.uid);
  const committedProfile = await runTransaction(db, async transaction => {
    const current = await transaction.get(reference);
    assertCurrent();
    if (!current.exists() || current.data().signupProvider !== 'google') throw failure('google/account-unavailable');
    if (current.data().isSuspended || current.data().accountDeletionPending) throw failure('google/account-unavailable');
    const updates: Partial<User> = { displayName, username, isProfileSetup: true, googleProfileSetupCompleted: true };
    if (photo !== undefined) updates.profileImageUrl = photo;
    transaction.update(reference, updates);
    return { ...current.data(), ...updates, id: account.uid } as User;
  });
  assertCurrent();
  // The session resolver publishes once, including Firebase verification.
  const profile = await authSessionService.resolveCommittedProfile(committedProfile);
  assertCurrent();
  if (!profile?.googleProfileSetupCompleted) throw failure('google/profile-incomplete');
  return profile;
}
