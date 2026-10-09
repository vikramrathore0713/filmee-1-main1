import * as firestore from 'firebase/firestore';
import { cleanupOwnedAccount as cleanup } from '../shared/sparkAccountDeletion';

export const cleanupOwnedAccount = (db: firestore.Firestore, uid: string, assertCurrent: () => void, onProgress?: (message: string) => void) =>
    cleanup(db, uid, assertCurrent, firestore, onProgress);
