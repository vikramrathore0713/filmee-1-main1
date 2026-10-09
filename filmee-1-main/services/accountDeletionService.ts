import { deleteUser, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { auth, db } from '../src/firebase';
import { cleanupOwnedAccount } from './sparkAccountDeletion';

export async function deleteOwnAccount(password: string, onProgress: (message: string) => void = () => {}): Promise<void> {
    const account = auth.currentUser;
    if (!account?.email) throw new Error('Please sign in again.');
    if (!password) throw new Error('Enter your password to confirm deletion.');
    // Wrong/stale credentials fail before cleanup. This uses Spark-supported
    // Auth and Firestore APIs; no Cloud Function or admin credentials are needed.
    onProgress('Confirming your password…');
    await reauthenticateWithCredential(account, EmailAuthProvider.credential(account.email, password));
    await account.getIdToken(true);
    if (auth.currentUser?.uid !== account.uid) throw new Error('Please sign in again.');
    const assertCurrent = () => {
        if (auth.currentUser?.uid !== account.uid) throw new Error('Please sign in again.');
    };
    await cleanupOwnedAccount(db, account.uid, assertCurrent, onProgress);
    assertCurrent();
    onProgress('Finishing account deletion…');
    await deleteUser(account);
}
