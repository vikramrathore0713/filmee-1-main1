import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
    account: { uid: 'owner', email: 'owner@example.com', emailVerified: false, getIdToken: vi.fn() },
    auth: { currentUser: null as any }, credential: vi.fn(), reauthenticate: vi.fn(), callable: vi.fn(), remove: vi.fn(),
}));
vi.mock('../src/firebase', () => ({ auth: mocks.auth, firebaseApp: {} }));
vi.mock('firebase/auth', () => ({ EmailAuthProvider: { credential: mocks.credential }, reauthenticateWithCredential: mocks.reauthenticate }));
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: mocks.callable }));
import { deleteOwnAccount } from '../services/accountDeletionService';
beforeEach(() => {
    vi.clearAllMocks(); mocks.auth.currentUser = mocks.account; mocks.credential.mockReturnValue('credential');
    mocks.reauthenticate.mockResolvedValue(undefined); mocks.account.getIdToken.mockResolvedValue('token');
    mocks.callable.mockReturnValue(mocks.remove); mocks.remove.mockResolvedValue({ data: { deleted: true } });
});
describe('account deletion authorization', () => {
    it('reauthenticates unverified owners first and sends no password or user selector to cleanup', async () => {
        await deleteOwnAccount('password');
        expect(mocks.credential).toHaveBeenCalledWith('owner@example.com', 'password');
        expect(mocks.reauthenticate).toHaveBeenCalledWith(mocks.account, 'credential');
        expect(mocks.account.getIdToken).toHaveBeenCalledWith(true); expect(mocks.remove).toHaveBeenCalledWith({});
        expect(mocks.reauthenticate.mock.invocationCallOrder[0]).toBeLessThan(mocks.remove.mock.invocationCallOrder[0]);
    });
    it('does not start cleanup with a wrong password or missing session', async () => {
        mocks.reauthenticate.mockRejectedValueOnce(new Error('wrong password'));
        await expect(deleteOwnAccount('wrong')).rejects.toThrow('wrong password'); expect(mocks.remove).not.toHaveBeenCalled();
        mocks.auth.currentUser = null; await expect(deleteOwnAccount('password')).rejects.toThrow('sign in');
    });
    it('does not delete a replacement session during reauthentication', async () => {
        mocks.reauthenticate.mockImplementationOnce(async () => { mocks.auth.currentUser = { uid: 'victim' }; });
        await expect(deleteOwnAccount('password')).rejects.toThrow('sign in'); expect(mocks.remove).not.toHaveBeenCalled();
    });
    it('surfaces failed server cleanup and never assumes deletion succeeded', async () => {
        mocks.remove.mockRejectedValueOnce({ code: 'functions/unavailable' });
        await expect(deleteOwnAccount('password')).rejects.toMatchObject({ code: 'functions/unavailable' });
        mocks.remove.mockResolvedValueOnce({ data: { deleted: false } });
        await expect(deleteOwnAccount('password')).rejects.toThrow('not confirmed');
    });
});
