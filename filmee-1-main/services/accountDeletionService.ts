import { deleteUser, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db } from '../src/firebase';
import { deletePredictAccountData } from './predictService';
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
    // A permitted read of this deliberately absent document proves the server
    // supports activity cleanup. Old rules deny it, before any deletion writes.
    try {
        await getDocFromServer(doc(db, 'account_deletions', account.uid, 'cleanupCapabilities', 'activity-v2'));
    } catch (error) {
        if ((error as { code?: string })?.code === 'permission-denied') {
            throw new Error('Account deletion is being updated. Please try again shortly.');
        }
        throw error;
    }
    assertCurrent();
    await cleanupOwnedAccount(db, account.uid, assertCurrent, onProgress);
    assertCurrent();
    onProgress('Removing your box-office predictions…');
    await deletePredictAccountData();
    assertCurrent();
    onProgress('Finishing account deletion…');
    await deleteUser(account);
}
