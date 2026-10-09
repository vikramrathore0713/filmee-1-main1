import { sendEmailVerification, type User as FirebaseUser } from 'firebase/auth';
import { auth } from '../src/firebase';
import { readLocalStorage, writeLocalStorage } from '../utils/browserStorage';
import { authSessionService } from './authSessionService';

const COOLDOWN = 60_000;
const sending = new Map<string, Promise<void>>();
const key = (uid: string) => `filmee:verification-sent:${uid}`;

export function verificationResendSeconds(uid: string, now = Date.now()): number {
    const sent = Number(readLocalStorage(key(uid)) || 0);
    return Math.max(0, Math.min(60, Math.ceil((sent + COOLDOWN - now) / 1000)));
}

export function verificationEmailIsSending(uid: string): boolean {
    return sending.has(uid);
}

export function verificationEmailWasSent(uid: string): boolean {
    return Number(readLocalStorage(key(uid)) || 0) > 0;
}

export function sendVerificationEmail(account: FirebaseUser | null = auth.currentUser): Promise<void> {
    if (!account || auth.currentUser?.uid !== account.uid) return Promise.reject(new Error('Please sign in again.'));
    if (account.emailVerified) return Promise.resolve();
    const existing = sending.get(account.uid);
    if (existing) return existing;
    if (verificationResendSeconds(account.uid)) return Promise.reject(new Error('Please wait before requesting another email.'));
    // No custom action URL: Firebase uses the project's existing email template.
    const task = sendEmailVerification(account).then(() => {
        writeLocalStorage(key(account.uid), String(Date.now()));
    }).finally(() => { sending.delete(account.uid); });
    sending.set(account.uid, task);
    return task;
}

export async function checkEmailVerification(): Promise<boolean> {
    const account = auth.currentUser;
    if (!account) throw new Error('Please sign in again.');
    await account.reload();
    if (auth.currentUser?.uid !== account.uid) return false;
    if (!account.emailVerified) return false;
    // Security rules need the refreshed email_verified token, not just UI state.
    await account.getIdToken(true);
    if (auth.currentUser?.uid !== account.uid) return false;
    const profile = await authSessionService.getCurrentUser();
    if (!profile) throw new Error('We could not load your account. Please try again.');
    return authSessionService.publishAuthenticatedProfile(profile);
}
