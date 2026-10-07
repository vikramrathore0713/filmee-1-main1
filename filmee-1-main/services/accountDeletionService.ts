import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { auth, firebaseApp } from '../src/firebase';

export async function deleteOwnAccount(password: string): Promise<void> {
    const account = auth.currentUser;
    if (!account?.email) throw new Error('Please sign in again.');
    if (!password) throw new Error('Enter your password to confirm deletion.');
    // Wrong/stale credentials fail before cleanup. The password stays in the
    // Firebase Auth request; it is never sent to the deletion function.
    await reauthenticateWithCredential(account, EmailAuthProvider.credential(account.email, password));
    await account.getIdToken(true);
    if (auth.currentUser?.uid !== account.uid) throw new Error('Please sign in again.');
    const { getFunctions, httpsCallable } = await import('firebase/functions');
    const remove = httpsCallable<Record<string, never>, { deleted: boolean }>(getFunctions(firebaseApp), 'deleteOwnAccount', { timeout: 540_000 });
    const result = await remove({});
    if (result.data.deleted !== true) throw new Error('Deletion was not confirmed. Please try again.');
}
