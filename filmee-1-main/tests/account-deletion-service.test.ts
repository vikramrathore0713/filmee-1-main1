import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
    account: { uid: 'owner', email: 'owner@example.com', emailVerified: false, getIdToken: vi.fn() },
    auth: { currentUser: null as any }, credential: vi.fn(), reauthenticate: vi.fn(), cleanup: vi.fn(), remove: vi.fn(),
    readCapability: vi.fn(), predictions: vi.fn(),
}));
vi.mock('../src/firebase', () => ({ auth: mocks.auth, db: {} }));
vi.mock('firebase/auth', () => ({ EmailAuthProvider: { credential: mocks.credential }, reauthenticateWithCredential: mocks.reauthenticate, deleteUser: mocks.remove }));
vi.mock('firebase/firestore', () => ({ doc: (_db: unknown, ...path: string[]) => path.join('/'), getDocFromServer: mocks.readCapability }));
vi.mock('../services/predictService', () => ({ deletePredictAccountData: mocks.predictions }));
vi.mock('../services/sparkAccountDeletion', () => ({ cleanupOwnedAccount: mocks.cleanup }));
import { deleteOwnAccount } from '../services/accountDeletionService';
beforeEach(() => {
    vi.clearAllMocks(); mocks.predictions.mockReset().mockResolvedValue({deleted:true}); mocks.auth.currentUser = mocks.account; mocks.credential.mockReturnValue('credential');
    mocks.reauthenticate.mockResolvedValue(undefined); mocks.account.getIdToken.mockResolvedValue('token');
    mocks.cleanup.mockReset().mockResolvedValue(undefined); mocks.remove.mockReset().mockResolvedValue(undefined);
    mocks.readCapability.mockReset().mockResolvedValue({ exists: () => false });
});
describe('account deletion authorization', () => {
    it('reauthenticates unverified owners before UID cleanup, then deletes the same Auth account without a callable', async () => {
        await deleteOwnAccount('password');
        expect(mocks.credential).toHaveBeenCalledWith('owner@example.com', 'password');
        expect(mocks.reauthenticate).toHaveBeenCalledWith(mocks.account, 'credential');
        expect(mocks.account.getIdToken).toHaveBeenCalledWith(true);
        expect(mocks.cleanup).toHaveBeenCalledWith({}, 'owner', expect.any(Function), expect.any(Function));
        expect(mocks.remove).toHaveBeenCalledWith(mocks.account);
        expect(mocks.reauthenticate.mock.invocationCallOrder[0]).toBeLessThan(mocks.cleanup.mock.invocationCallOrder[0]);
        expect(mocks.readCapability).toHaveBeenCalledWith('account_deletions/owner/cleanupCapabilities/activity-v2');
        expect(mocks.account.getIdToken.mock.invocationCallOrder[0]).toBeLessThan(mocks.readCapability.mock.invocationCallOrder[0]);
        expect(mocks.readCapability.mock.invocationCallOrder[0]).toBeLessThan(mocks.cleanup.mock.invocationCallOrder[0]);
        expect(mocks.cleanup.mock.invocationCallOrder[0]).toBeLessThan(mocks.remove.mock.invocationCallOrder[0]);
    });
    it('reports progress for confirmation, cleanup and the final Auth removal', async () => {
        const progress = vi.fn();
        mocks.cleanup.mockImplementationOnce(async (_db, _uid, _assertCurrent, onProgress) => {
            onProgress('Removing your lists and connections…');
        });
        await deleteOwnAccount('password', progress);
        expect(progress.mock.calls.map(call => call[0])).toEqual([
            'Confirming your password…', 'Removing your lists and connections…', 'Removing your box-office predictions…', 'Finishing account deletion…',
        ]);
    });
    it('retains Auth when private prediction cleanup fails, so account deletion can be retried', async () => {
        mocks.predictions.mockRejectedValueOnce(new Error('retry prediction cleanup'));
        await expect(deleteOwnAccount('password')).rejects.toThrow('retry prediction cleanup');
        expect(mocks.remove).not.toHaveBeenCalled();
    });
    it('does not start cleanup with a wrong password or missing session', async () => {
        mocks.reauthenticate.mockRejectedValueOnce(new Error('wrong password'));
        await expect(deleteOwnAccount('wrong')).rejects.toThrow('wrong password'); expect(mocks.cleanup).not.toHaveBeenCalled(); expect(mocks.remove).not.toHaveBeenCalled();
        mocks.auth.currentUser = null; await expect(deleteOwnAccount('password')).rejects.toThrow('sign in');
    });
    it('does not delete a replacement session during reauthentication', async () => {
        mocks.reauthenticate.mockImplementationOnce(async () => { mocks.auth.currentUser = { uid: 'victim' }; });
        await expect(deleteOwnAccount('password')).rejects.toThrow('sign in'); expect(mocks.remove).not.toHaveBeenCalled();
    });
    it('preserves Auth when Firestore cleanup fails and surfaces an Auth deletion failure for retry', async () => {
        mocks.cleanup.mockRejectedValueOnce({ code: 'permission-denied' });
        await expect(deleteOwnAccount('password')).rejects.toMatchObject({ code: 'permission-denied' });
        expect(mocks.remove).not.toHaveBeenCalled();
        mocks.remove.mockRejectedValueOnce({ code: 'auth/network-request-failed' });
        await expect(deleteOwnAccount('password')).rejects.toMatchObject({ code: 'auth/network-request-failed' });
    });
    it('checks that the same account is still active throughout cleanup and before Auth deletion', async () => {
        mocks.cleanup.mockImplementationOnce(async (_db, _uid, assertCurrent) => {
            mocks.auth.currentUser = { uid: 'victim' }; assertCurrent();
        });
        await expect(deleteOwnAccount('password')).rejects.toThrow('sign in');
        expect(mocks.remove).not.toHaveBeenCalled();
    });
    it('does not partially delete an account when the server still has old activity rules', async () => {
        mocks.readCapability.mockRejectedValueOnce({ code: 'permission-denied' });
        await expect(deleteOwnAccount('password')).rejects.toThrow('Account deletion is being updated');
        expect(mocks.cleanup).not.toHaveBeenCalled();
        expect(mocks.remove).not.toHaveBeenCalled();
    });
    it('does not delete data when the server capability cannot be checked', async () => {
        mocks.readCapability.mockRejectedValueOnce({ code: 'unavailable' });
        await expect(deleteOwnAccount('password')).rejects.toMatchObject({ code: 'unavailable' });
        expect(mocks.cleanup).not.toHaveBeenCalled();
        expect(mocks.remove).not.toHaveBeenCalled();
    });
    it('checks the account again after the server capability read', async () => {
        mocks.readCapability.mockImplementationOnce(async () => { mocks.auth.currentUser = { uid: 'victim' }; });
        await expect(deleteOwnAccount('password')).rejects.toThrow('sign in');
        expect(mocks.cleanup).not.toHaveBeenCalled();
        expect(mocks.remove).not.toHaveBeenCalled();
    });
});
