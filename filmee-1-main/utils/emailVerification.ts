import type { User as FirebaseUser } from 'firebase/auth';
import type { User } from '../types';

/** Only Firebase Auth can attest verification; never trust a profile/cache flag. */
export function withEmailVerification(profile: User, account: Pick<FirebaseUser, 'uid' | 'emailVerified'> | null): User {
    if (profile.requiresEmailVerification !== true) return profile;
    return { ...profile, emailVerified: account?.uid === profile.id && account.emailVerified === true };
}

export function needsEmailVerification(profile: User | null): boolean {
    return profile?.requiresEmailVerification === true && profile.emailVerified !== true;
}

export function needsAccountAction(profile: User | null): boolean {
    return profile?.accountDeletionPending === true || needsEmailVerification(profile);
}
