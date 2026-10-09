import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    account: { uid: 'new', emailVerified: false, reload: vi.fn(), getIdToken: vi.fn() },
    auth: { currentUser: null as any }, send: vi.fn(), getProfile: vi.fn(), publish: vi.fn(),
}));
vi.mock('../src/firebase', () => ({ auth: mocks.auth }));
vi.mock('firebase/auth', () => ({ sendEmailVerification: mocks.send }));
vi.mock('../services/authSessionService', () => ({ authSessionService: { getCurrentUser: mocks.getProfile, publishAuthenticatedProfile: mocks.publish } }));
import { checkEmailVerification, sendVerificationEmail, verificationResendSeconds, verificationEmailWasSent, verificationEmailIsSending } from '../services/emailVerificationService';
import { withEmailVerification, needsEmailVerification } from '../utils/emailVerification';
import type { User } from '../types';
const profile = { id: 'new', username: 'member', requiresEmailVerification: true, emailVerified: true } as User;

beforeEach(() => {
    localStorage.clear(); vi.clearAllMocks(); mocks.account.emailVerified = false; mocks.auth.currentUser = mocks.account;
    mocks.send.mockResolvedValue(undefined); mocks.account.reload.mockResolvedValue(undefined); mocks.account.getIdToken.mockResolvedValue('fresh'); mocks.publish.mockReturnValue(true);
    mocks.getProfile.mockResolvedValue(profile);
});
describe('trusted email verification', () => {
    it('does not accept a forged profile verification flag', () => {
        expect(needsEmailVerification(withEmailVerification(profile, mocks.account))).toBe(true);
        expect(needsEmailVerification(withEmailVerification(profile, null))).toBe(true);
        expect(needsEmailVerification(withEmailVerification(profile, { uid: 'someone-else', emailVerified: true }))).toBe(true);
    });
    it('accepts Firebase verification for the matching account and preserves legacy access', () => {
        expect(needsEmailVerification(withEmailVerification(profile, { uid: 'new', emailVerified: true }))).toBe(false);
        expect(needsEmailVerification(withEmailVerification({ ...profile, requiresEmailVerification: undefined }, mocks.account))).toBe(false);
    });
    it('uses the existing template, deduplicates sends and enforces a cooldown', async () => {
        await Promise.all([sendVerificationEmail(), sendVerificationEmail()]);
        expect(mocks.send).toHaveBeenCalledTimes(1); expect(mocks.send).toHaveBeenCalledWith(mocks.account);
        expect(verificationEmailWasSent('new')).toBe(true); expect(verificationResendSeconds('new')).toBe(60);
        await expect(sendVerificationEmail()).rejects.toThrow('Please wait');
    });
    it('exposes initial delivery progress and clears it after failure so the screen can offer retry', async () => {
        let reject!: (error: Error) => void;
        mocks.send.mockImplementationOnce(() => new Promise<void>((_, fail) => { reject = fail; }));
        const task = sendVerificationEmail();
        expect(verificationEmailIsSending('new')).toBe(true);
        expect(verificationEmailIsSending('another-user')).toBe(false);
        expect(sendVerificationEmail()).toBe(task);
        reject(new Error('unavailable'));
        await expect(task).rejects.toThrow('unavailable');
        expect(verificationEmailIsSending('new')).toBe(false);
        expect(verificationResendSeconds('new')).toBe(0);
        await sendVerificationEmail();
        expect(verificationEmailWasSent('new')).toBe(true);
    });
    it('permits recovery after an email delivery failure', async () => {
        mocks.send.mockRejectedValueOnce(new Error('unavailable'));
        await expect(sendVerificationEmail()).rejects.toThrow('unavailable');
        expect(verificationEmailWasSent('new')).toBe(false);
        await sendVerificationEmail(); expect(mocks.send).toHaveBeenCalledTimes(2);
    });
    it('does not publish or refresh a token when the link has not been used', async () => {
        expect(await checkEmailVerification()).toBe(false); expect(mocks.publish).not.toHaveBeenCalled(); expect(mocks.account.getIdToken).not.toHaveBeenCalled();
    });
    it('reloads Firebase and refreshes the token before granting access', async () => {
        mocks.account.reload.mockImplementationOnce(async () => { mocks.account.emailVerified = true; });
        expect(await checkEmailVerification()).toBe(true); expect(mocks.account.getIdToken).toHaveBeenCalledWith(true);
        expect(mocks.publish).toHaveBeenCalledWith(profile);
        expect(mocks.account.getIdToken.mock.invocationCallOrder[0]).toBeLessThan(mocks.publish.mock.invocationCallOrder[0]);
    });
    it('does not verify a different session if the user signs out during the request', async () => {
        mocks.account.reload.mockImplementationOnce(async () => { mocks.account.emailVerified = true; mocks.auth.currentUser = null; });
        expect(await checkEmailVerification()).toBe(false); expect(mocks.publish).not.toHaveBeenCalled();
    });
    it('fails closed if Firebase refresh or profile loading fails', async () => {
        mocks.account.emailVerified = true; mocks.account.getIdToken.mockRejectedValueOnce(new Error('offline'));
        await expect(checkEmailVerification()).rejects.toThrow('offline'); expect(mocks.publish).not.toHaveBeenCalled();
        mocks.getProfile.mockResolvedValueOnce(null); await expect(checkEmailVerification()).rejects.toThrow('load your account');
    });
});
