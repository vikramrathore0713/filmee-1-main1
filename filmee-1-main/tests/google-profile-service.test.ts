import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as any }, matches: vi.fn(), transaction: vi.fn(), update: vi.fn(), resolve: vi.fn(), upload: vi.fn(),
}));
vi.mock('../src/firebase', () => ({ auth: mocks.auth, db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => name, doc: (_db: unknown, ...path: string[]) => path.join('/'),
  query: (...parts: unknown[]) => parts, where: (...parts: unknown[]) => parts,
  getDocs: mocks.matches, runTransaction: mocks.transaction,
}));
vi.mock('../services/authSessionService', () => ({ authSessionService: { getCurrentUser: mocks.resolve } }));
vi.mock('../services/sparkMediaService', () => ({ uploadSparkImage: mocks.upload }));
import { completeGoogleProfile } from '../services/googleProfileService';
let stored: any;
const input = { displayName: ' My Film Name ', username: '@My_Film_Name' };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.currentUser = { uid: 'owner' };
  stored = { id: 'owner', signupProvider: 'google', username: 'generated_123', displayName: 'Google Name',
    profileImageUrl: 'google.jpg', bio: 'Keep my bio', settings: { private: true }, email: 'owner@example.com', isAdmin: false };
  mocks.matches.mockReset().mockResolvedValue({ docs: [] });
  mocks.transaction.mockReset().mockImplementation(async (_db, callback) => callback({
    get: async () => ({ exists: () => !!stored, data: () => stored }),
    update: (reference: unknown, fields: unknown) => { mocks.update(reference, fields); stored = { ...stored, ...fields as object }; },
  }));
  mocks.resolve.mockReset().mockImplementation(async () => stored);
  mocks.upload.mockReset().mockResolvedValue('/api/media?id=avatar');
});
describe('Google profile completion', () => {
  it('saves chosen names and completion metadata while preserving all other profile data', async () => {
    const profile = await completeGoogleProfile(input);
    expect(mocks.update).toHaveBeenCalledWith('users/owner', {
      displayName: 'My Film Name', username: 'my_film_name', isProfileSetup: true, googleProfileSetupCompleted: true,
    });
    expect(profile).toMatchObject({ bio: 'Keep my bio', settings: { private: true }, profileImageUrl: 'google.jpg',
      email: 'owner@example.com', signupProvider: 'google', isAdmin: false });
    expect(mocks.resolve).toHaveBeenCalledExactlyOnceWith({ refresh: true });
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it('allows the member to keep their existing username', async () => {
    mocks.matches.mockResolvedValue({ docs: [{ id: 'owner' }] });
    await completeGoogleProfile({ ...input, username: 'generated_123' });
    expect(stored.username).toBe('generated_123');
  });
  it('rejects a username belonging to another account before changing anything', async () => {
    mocks.matches.mockResolvedValue({ docs: [{ id: 'other' }] });
    await expect(completeGoogleProfile(input)).rejects.toMatchObject({ code: 'signup/username-taken' });
    expect(mocks.update).not.toHaveBeenCalled(); expect(mocks.upload).not.toHaveBeenCalled();
  });
  it.each([{ displayName: '   ', username: 'fine' }, { displayName: 'a'.repeat(61), username: 'fine' },
    { displayName: 'Name', username: 'ab' }, { displayName: 'Name', username: 'has spaces' }])('validates user choices before any database work: %j', async invalid => {
    await expect(completeGoogleProfile(invalid)).rejects.toThrow();
    expect(mocks.matches).not.toHaveBeenCalled(); expect(mocks.update).not.toHaveBeenCalled();
  });
  it('uploads a selected photo using the existing avatar storage', async () => {
    const photo = new Blob(['photo'], { type: 'image/jpeg' });
    await completeGoogleProfile({ ...input, photo });
    expect(mocks.upload).toHaveBeenCalledWith(expect.any(File), 'profile_images/owner.jpg');
    expect(stored.profileImageUrl).toBe('/api/media?id=avatar');
  });
  it('allows removing the Google photo without requiring a replacement', async () => {
    await completeGoogleProfile({ ...input, removePhoto: true });
    expect(stored.profileImageUrl).toBe(''); expect(mocks.upload).not.toHaveBeenCalled();
  });
  it('keeps incomplete setup retryable after a failed photo upload', async () => {
    mocks.upload.mockRejectedValueOnce({ code: 'unavailable' });
    const photo = new Blob(['photo'], { type: 'image/jpeg' });
    await expect(completeGoogleProfile({ ...input, photo })).rejects.toMatchObject({ code: 'unavailable' });
    expect(mocks.update).not.toHaveBeenCalled();
    await completeGoogleProfile({ ...input, photo }); expect(stored.googleProfileSetupCompleted).toBe(true);
  });
  it('keeps setup retryable after a failed profile write', async () => {
    mocks.transaction.mockRejectedValueOnce({ code: 'unavailable' });
    await expect(completeGoogleProfile(input)).rejects.toMatchObject({ code: 'unavailable' });
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(stored.googleProfileSetupCompleted).toBeUndefined();
    await completeGoogleProfile(input); expect(stored.googleProfileSetupCompleted).toBe(true);
  });
  it.each([null, { signupProvider: undefined }, { signupProvider: 'google', isSuspended: true },
    { signupProvider: 'google', accountDeletionPending: true }])('rejects missing, password and unavailable profiles: %j', async flags => {
    stored = flags === null ? null : { ...stored, ...flags };
    await expect(completeGoogleProfile(input)).rejects.toMatchObject({ code: 'google/account-unavailable' });
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('requires an active session', async () => {
    mocks.auth.currentUser = null;
    await expect(completeGoogleProfile(input)).rejects.toMatchObject({ code: 'auth/unauthenticated' });
    expect(mocks.matches).not.toHaveBeenCalled();
  });
  it('does not write a replacement session after a username lookup', async () => {
    mocks.matches.mockImplementationOnce(async () => { mocks.auth.currentUser = { uid: 'other' }; return { docs: [] }; });
    await expect(completeGoogleProfile(input)).rejects.toMatchObject({ code: 'auth/session-changed' });
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('does not hand off an incomplete session after a successful write', async () => {
    mocks.resolve.mockResolvedValueOnce(null);
    await expect(completeGoogleProfile(input)).rejects.toMatchObject({ code: 'google/profile-incomplete' });
    await completeGoogleProfile(input); expect(stored.googleProfileSetupCompleted).toBe(true);
  });
});
