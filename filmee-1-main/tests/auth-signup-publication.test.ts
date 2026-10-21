import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types';

const firebaseMocks = vi.hoisted(() => {
  type FirebaseAccount = { uid: string; emailVerified?: boolean };
  type AuthObserver = {
    active: boolean;
    callback: (user: FirebaseAccount | null) => void | Promise<void>;
  };

  const observers: AuthObserver[] = [];
  const auth = {
    authStateReady: vi.fn<() => Promise<void>>().mockResolvedValue(),
    currentUser: null as FirebaseAccount | null,
  };

  return {
    auth,
    observers,
    emitAuthState(user: FirebaseAccount | null) {
      auth.currentUser = user;
      if(user)Object.assign(user,{emailVerified:user.emailVerified ?? false,reload:vi.fn().mockResolvedValue(undefined),getIdTokenResult:vi.fn(async()=>({claims:{email_verified:(user as any).emailVerified===true}})),getIdToken:vi.fn().mockResolvedValue('fresh')});
      observers
        .filter((observer) => observer.active)
        .forEach((observer) => void observer.callback(user));
    },
    onAuthStateChanged: vi.fn((
      _auth: unknown,
      callback: AuthObserver['callback'],
    ) => {
      const observer = { active: true, callback };
      observers.push(observer);
      return () => { observer.active = false; };
    }),
    createUserWithEmailAndPassword: vi.fn(),
    signInWithEmailAndPassword: vi.fn(),
    signInWithCredential: vi.fn(),
    runTransaction: vi.fn(),
    getDoc: vi.fn(),
    getDocs: vi.fn(),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    deleteDoc: vi.fn(),
    batchDelete: vi.fn(),
    batchCommit: vi.fn().mockResolvedValue(undefined),
    sendEmailVerification: vi.fn(),
    updateProfile: vi.fn(),
    updateEmail: vi.fn(),
  };
});

vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: firebaseMocks.createUserWithEmailAndPassword,
  signInWithEmailAndPassword: firebaseMocks.signInWithEmailAndPassword,
  signInWithCredential: firebaseMocks.signInWithCredential,
  GoogleAuthProvider: { credential: (_id: unknown, accessToken: string) => ({ accessToken }) },
  signOut: vi.fn(),
  onAuthStateChanged: firebaseMocks.onAuthStateChanged,
  onIdTokenChanged: firebaseMocks.onAuthStateChanged,
  updateEmail: firebaseMocks.updateEmail,
  sendPasswordResetEmail: vi.fn(),
  confirmPasswordReset: vi.fn(),
  verifyPasswordResetCode: vi.fn(),
  sendEmailVerification: firebaseMocks.sendEmailVerification,
  updateProfile: firebaseMocks.updateProfile,
}));

vi.mock('firebase/firestore', () => {
  const makeReference = (...parts: unknown[]) => ({ parts });

  return {
    collection: vi.fn(makeReference),
    doc: vi.fn(makeReference),
    getDoc: firebaseMocks.getDoc,
    getDocFromServer: firebaseMocks.getDoc,
    getDocs: firebaseMocks.getDocs,
    setDoc: firebaseMocks.setDoc,
    addDoc: vi.fn(),
    updateDoc: firebaseMocks.updateDoc,
    deleteDoc: firebaseMocks.deleteDoc,
    writeBatch: vi.fn(() => ({ delete: firebaseMocks.batchDelete, commit: firebaseMocks.batchCommit })),
    query: vi.fn(makeReference),
    where: vi.fn(makeReference),
    orderBy: vi.fn(makeReference),
    limit: vi.fn(makeReference),
    startAfter: vi.fn(makeReference),
    documentId: vi.fn(() => '__name__'),
    onSnapshot: vi.fn(() => vi.fn()),
    getCountFromServer: vi.fn(),
    increment: vi.fn((value: number) => value),
    runTransaction: firebaseMocks.runTransaction,
  };
});

vi.mock('../services/googleIdentityService', () => ({
  requestGoogleAccessToken: vi.fn().mockResolvedValue('controlled-google-token'),
}));

vi.mock('../src/firebase', () => ({
  auth: firebaseMocks.auth,
  authPersistenceReady: Promise.resolve(),
  db: {},
  firebaseApp: {},
}));

import { mockDb } from '../mockDb';
import { authSessionService } from '../services/authSessionService';

const profile = (overrides: Partial<User> = {}): User => ({
  id: 'new-user',
  username: 'newuser',
  displayName: 'New User',
  email: 'new@example.com',
  bio: '',
  profileImageUrl: 'avatar.png',
  isProfileSetup: true,
  isAdmin: false,
  badgeEligibleReviewCount: 0,
  ...overrides,
});

describe('signup auth profile publication', () => {
  const subscriptions: Array<() => void> = [];

  beforeEach(() => {
    window.localStorage.clear();
    firebaseMocks.auth.currentUser = null;
    mockDb.currentUser = null;
    firebaseMocks.deleteDoc.mockReset().mockResolvedValue(undefined);
    firebaseMocks.batchDelete.mockReset();
    firebaseMocks.batchCommit.mockReset().mockResolvedValue(undefined);
    firebaseMocks.createUserWithEmailAndPassword.mockReset();
    firebaseMocks.signInWithEmailAndPassword.mockReset();
    firebaseMocks.signInWithCredential.mockReset();
    firebaseMocks.runTransaction.mockReset();
    firebaseMocks.sendEmailVerification.mockReset().mockResolvedValue(undefined);
    firebaseMocks.updateProfile.mockReset().mockResolvedValue(undefined);
    firebaseMocks.updateEmail.mockReset().mockResolvedValue(undefined);
    firebaseMocks.getDoc.mockReset();
    firebaseMocks.getDocs.mockReset();
    firebaseMocks.getDocs.mockResolvedValue({ empty: true, docs: [] });
    firebaseMocks.setDoc.mockReset();
    firebaseMocks.setDoc.mockResolvedValue(undefined);
    firebaseMocks.updateDoc.mockReset();
    firebaseMocks.updateDoc.mockResolvedValue(undefined);
  });

  afterEach(() => {
    subscriptions.splice(0).forEach((unsubscribe) => unsubscribe());
    vi.unstubAllGlobals();
  });

  it('finishes Google signup when another profile lookup starts during the session handoff', async () => {
    let saved: User | undefined;
    let pauseRead = false;
    let finishRead!: () => void;
    const pendingRead = new Promise<void>(resolve => { finishRead = resolve; });
    let secondaryRead: Promise<User | null> | undefined;
    const snapshot = (value?: User) => ({ exists: () => Boolean(value), data: () => value, metadata: { fromCache: false } });
    firebaseMocks.getDoc.mockImplementation(async (reference) => {
      if (reference.parts[1] !== 'users') return snapshot();
      if (pauseRead) await pendingRead;
      return snapshot(saved);
    });
    firebaseMocks.runTransaction.mockImplementation(async (_db, callback) => callback({
      get: firebaseMocks.getDoc,
      set: (_reference: unknown, value: User) => { saved = value; },
    }));
    firebaseMocks.signInWithCredential.mockImplementation(async () => {
      const account = { uid: 'google-new', email: 'google@example.test', emailVerified: true,
        displayName: 'Google Member', photoURL: null, providerData: [{ providerId: 'google.com' }] };
      firebaseMocks.emitAuthState(account);
      return { user: account };
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      email: 'google@example.test', email_verified: true, sub: 'google-account',
    }) }));
    const onUser = vi.fn((user: User | null) => {
      if (user?.id === 'google-new' && !pauseRead) {
        pauseRead = true;
        secondaryRead = authSessionService.getCurrentUser();
      }
    });
    subscriptions.push(authSessionService.subscribe(onUser));
    try {
      await expect(mockDb.loginWithGoogle()).resolves.toMatchObject({
        id: 'google-new', signupProvider: 'google', emailVerified: true,
      });
      expect(saved?.signupProvider).toBe('google');
      expect(mockDb.currentUser?.id).toBe('google-new');
      expect(onUser).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'google-new' }),
        expect.objectContaining({ loading: false, phase: 'ready' }));
    } finally {
      finishRead();
      await secondaryRead;
    }
  });

  it('keeps the created profile when an older auth-state read reports it missing', async () => {
    const pendingProfileReads: Array<(snapshot: { exists: () => false }) => void> = [];
    firebaseMocks.getDoc.mockImplementation(() => new Promise((resolve) => {
      pendingProfileReads.push(resolve);
    }));
    firebaseMocks.createUserWithEmailAndPassword.mockImplementation(async () => {
      const account = { uid: 'new-user' };
      firebaseMocks.emitAuthState(account);
      return { user: account };
    });

    const onUser = vi.fn<(user: User | null, state?: import('../services/authSessionService').AuthSessionState) => void>();
    subscriptions.push(authSessionService.subscribe(onUser));

    const registeredUser = await mockDb.register({
      email: 'new@example.com',
      password: 'correct horse battery staple',
      username: 'newuser',
      displayName: 'New User',
    });

    expect(registeredUser).toMatchObject({ id: 'new-user', username: 'newuser', requiresEmailVerification: true, emailVerified: false });
    expect(firebaseMocks.sendEmailVerification).toHaveBeenCalledWith(firebaseMocks.auth.currentUser);
    const stored = firebaseMocks.setDoc.mock.calls[0][1];
    expect(stored.requiresEmailVerification).toBe(true); expect(stored).not.toHaveProperty('emailVerified');
    expect(onUser).toHaveBeenLastCalledWith(registeredUser, expect.objectContaining({phase:'ready', loading:false}));
    expect(onUser.mock.calls.some(([user, state]) => user === null && state?.phase === 'ready')).toBe(false);

    pendingProfileReads.forEach((resolve) => resolve({ exists: () => false }));
    await Promise.resolve();
    await Promise.resolve();

    expect(onUser).toHaveBeenLastCalledWith(registeredUser, expect.objectContaining({phase:'ready', loading:false}));
    expect(onUser.mock.calls.some(([user, state]) => user === null && state?.phase === 'ready')).toBe(false);
  });

  it('keeps a pending account recoverable when Firebase cannot send the existing template', async () => {
    const account = { uid: 'send-failure', emailVerified: false };
    firebaseMocks.createUserWithEmailAndPassword.mockImplementation(async () => {
      firebaseMocks.auth.currentUser = account; return { user: account };
    });
    firebaseMocks.sendEmailVerification.mockRejectedValueOnce(new Error('email temporarily unavailable'));
    const user = await mockDb.register({ email: 'new@example.com', password: 'password', username: 'newuser' });
    expect(user).toMatchObject({ id: account.uid, requiresEmailVerification: true, emailVerified: false });
    expect(firebaseMocks.createUserWithEmailAndPassword).toHaveBeenCalledTimes(1);
    expect(mockDb.currentUser).toEqual(user);
  });

  it('returns after saving the profile while slow Auth metadata and email requests run independently', async () => {
    const account = { uid: 'slow-optional-requests', emailVerified: false };
    firebaseMocks.createUserWithEmailAndPassword.mockImplementation(async () => {
      firebaseMocks.auth.currentUser = account; return { user: account };
    });
    let finishDisplayName!: () => void;
    let finishEmail!: () => void;
    firebaseMocks.updateProfile.mockImplementationOnce(() => new Promise<void>(resolve => { finishDisplayName = resolve; }));
    firebaseMocks.sendEmailVerification.mockImplementationOnce(() => new Promise<void>(resolve => { finishEmail = resolve; }));
    const user = await mockDb.register({ email: 'new@example.com', password: 'password', username: 'newuser' });
    expect(user.id).toBe(account.uid);
    expect(firebaseMocks.setDoc).toHaveBeenCalledOnce();
    expect(firebaseMocks.getDocs).toHaveBeenCalledOnce();
    expect(firebaseMocks.updateProfile).toHaveBeenCalledOnce();
    // Email delivery starts even while the display-name request is unresolved.
    expect(firebaseMocks.sendEmailVerification).toHaveBeenCalledOnce();
    expect(mockDb.currentUser).toEqual(user);
    finishDisplayName(); finishEmail();
    await Promise.resolve(); await Promise.resolve();
  });

  it('does not publish signup success or send mail before the required profile write succeeds', async () => {
    const account = { uid: 'failed-profile-write', emailVerified: false };
    firebaseMocks.createUserWithEmailAndPassword.mockImplementation(async () => {
      firebaseMocks.auth.currentUser = account; return { user: account };
    });
    firebaseMocks.setDoc.mockRejectedValueOnce(new Error('profile write unavailable'));
    await expect(mockDb.register({ email: 'new@example.com', password: 'password', username: 'newuser' })).rejects.toThrow('profile write unavailable');
    expect(mockDb.currentUser).toBeNull();
    expect(firebaseMocks.sendEmailVerification).not.toHaveBeenCalled();
    expect(firebaseMocks.updateProfile).not.toHaveBeenCalled();
  });

  it('stores the same normalized email Firebase uses for the new profile rule', async () => {
    const account = { uid: 'normalized-email', emailVerified: false };
    firebaseMocks.createUserWithEmailAndPassword.mockImplementation(async () => {
      firebaseMocks.auth.currentUser = account; return { user: account };
    });
    const user = await mockDb.register({ email: ' NEW@Example.COM ', password: 'password', username: 'newuser' });
    expect(firebaseMocks.createUserWithEmailAndPassword).toHaveBeenCalledWith(firebaseMocks.auth, 'new@example.com', 'password');
    expect(user.email).toBe('new@example.com');
    expect(firebaseMocks.setDoc.mock.calls[0][1].email).toBe(user.email);
  });

  it('lets Firebase Auth decide email changes even when an orphan Firestore profile exists', async () => {
    const existingUser = profile();
    firebaseMocks.auth.currentUser = { uid: existingUser.id };
    mockDb.currentUser = existingUser;
    firebaseMocks.getDocs.mockResolvedValue({ empty: false, docs: [{ id: 'deleted-auth-uid', data: () => ({ email: 'reusable@example.com' }) }] });
    await mockDb.updateUserEmail(' REUSABLE@Example.com ');
    expect(firebaseMocks.getDocs).not.toHaveBeenCalled();
    expect(firebaseMocks.updateEmail).toHaveBeenCalledWith(firebaseMocks.auth.currentUser, 'reusable@example.com');
    expect(firebaseMocks.updateDoc).toHaveBeenCalledWith(expect.anything(), { email: 'reusable@example.com' });
  });

  it('does not change the profile when Firebase rejects an email already used by an active Auth account', async () => {
    const existingUser = profile(); firebaseMocks.auth.currentUser = { uid: existingUser.id }; mockDb.currentUser = existingUser;
    firebaseMocks.updateEmail.mockRejectedValueOnce({ code: 'auth/email-already-in-use' });
    await expect(mockDb.updateUserEmail('taken@example.com')).rejects.toMatchObject({ code: 'auth/email-already-in-use' });
    expect(firebaseMocks.updateDoc).not.toHaveBeenCalled(); expect(mockDb.currentUser.email).toBe(existingUser.email);
  });

  it('publishes an own-profile update without letting an older read overwrite the cache', async () => {
    const existingUser = profile();
    firebaseMocks.auth.currentUser = { uid: existingUser.id };
    mockDb.currentUser = existingUser;
    let resolveOlderProfile!: (snapshot: {
      exists: () => true;
      data: () => User;
    }) => void;
    firebaseMocks.getDoc.mockImplementation(() => new Promise((resolve) => {
      resolveOlderProfile = resolve;
    }));

    const onUser = vi.fn<(user: User | null, state?: import('../services/authSessionService').AuthSessionState) => void>();
    subscriptions.push(authSessionService.subscribe(onUser));
    firebaseMocks.emitAuthState({ uid: existingUser.id });

    await mockDb.updateUser(existingUser.id, { displayName: 'Updated Name' });
    resolveOlderProfile({ exists: () => true, data: () => existingUser });
    await Promise.resolve();
    await Promise.resolve();

    expect(onUser).toHaveBeenLastCalledWith({
      ...existingUser,
      displayName: 'Updated Name',
    }, expect.objectContaining({phase:'ready'}));
    expect(JSON.parse(window.localStorage.getItem('cachedUser') || '{}')).toMatchObject({
      id: existingUser.id,
      displayName: 'Updated Name',
    });
  });

  it('does not let an in-flight profile read undo a later sign-out event', async () => {
    let resolveProfile!: (snapshot: {
      exists: () => true;
      data: () => User;
    }) => void;
    firebaseMocks.getDoc.mockImplementation(() => new Promise((resolve) => {
      resolveProfile = resolve;
    }));

    const onUser = vi.fn<(user: User | null, state?: import('../services/authSessionService').AuthSessionState) => void>();
    subscriptions.push(authSessionService.subscribe(onUser));

    firebaseMocks.emitAuthState({ uid: 'new-user' });
    firebaseMocks.emitAuthState(null);
    resolveProfile({ exists: () => true, data: () => profile() });
    await Promise.resolve();
    await Promise.resolve();

    expect(onUser).toHaveBeenLastCalledWith(null, expect.objectContaining({phase:'ready', loading:false}));
  });

  it('restores a deletion recovery profile when cleanup removed the profile before Auth deletion completed', async () => {
    firebaseMocks.auth.currentUser = { uid: 'deleting-user' };
    firebaseMocks.getDoc.mockResolvedValueOnce({ exists: () => false });
    firebaseMocks.getDoc.mockResolvedValueOnce({ exists: () => true, data: () => ({ requestedAt: 'server-time' }) });
    const result = await authSessionService.getCurrentUser();
    expect(result).toMatchObject({ id: 'deleting-user', accountDeletionPending: true });
    expect(firebaseMocks.getDoc.mock.calls[1][0]).toMatchObject({ parts: [{}, 'account_deletions', 'deleting-user'] });
  });

  it('allows the sign-in profile loader to resume deletion when the Auth account still exists without its profile', async () => {
    firebaseMocks.auth.currentUser = { uid: 'deleting-user' };
    firebaseMocks.getDoc.mockResolvedValueOnce({ exists: () => false });
    firebaseMocks.getDoc.mockResolvedValueOnce({ exists: () => false });
    firebaseMocks.getDoc.mockResolvedValueOnce({ exists: () => true, data: () => ({ requestedAt: 'server-time' }) });
    const result = await mockDb.fetchUserProfile('deleting-user');
    expect(result).toMatchObject({ id: 'deleting-user', accountDeletionPending: true });
    expect(mockDb.currentUser).toEqual(result);
  });

  it('does not overwrite the signed-in admin profile when updating another member', async () => {
    const admin = profile({ id: 'admin-1', username: 'admin', isAdmin: true, verificationBadge: null });
    const member = profile({ id: 'member-1', username: 'member', verificationBadge: null });
    firebaseMocks.auth.currentUser = { uid: admin.id };
    mockDb.currentUser = admin;
    window.localStorage.setItem('cachedUser', JSON.stringify(admin));
    firebaseMocks.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ ...member, verificationBadge: 'critic' }),
    });

    const updatedMember = await mockDb.updateUser(member.id, { verificationBadge: 'critic' });

    expect(updatedMember).toMatchObject({ id: member.id, username: 'member', verificationBadge: 'critic' });
    expect(mockDb.currentUser).toEqual(admin);
    expect(JSON.parse(window.localStorage.getItem('cachedUser') || '{}')).toEqual(admin);
  });
  it('completes a durable photo save without waiting for slow historical queries', async () => {
    const member = profile(); firebaseMocks.auth.currentUser = { uid: member.id }; mockDb.currentUser = member;
    const finish: Array<(value: unknown) => void> = [];
    firebaseMocks.getDocs.mockImplementation(() => new Promise(resolve => finish.push(resolve)));
    const updated = await mockDb.updateUser(member.id, { profileImageUrl: '/api/media?id=new' }, { waitForContentSync: false });
    expect(updated.profileImageUrl).toBe('/api/media?id=new');
    expect(mockDb.currentUser.profileImageUrl).toBe(updated.profileImageUrl);
    expect(firebaseMocks.updateDoc).toHaveBeenCalledOnce();
    expect(finish).toHaveLength(3);
    finish.forEach(resolve => resolve({ docs: [] }));
    await Promise.resolve(); await Promise.resolve();
  });

  it('does not publish a new avatar or query historical content when its profile write fails', async () => {
    const member = profile(); firebaseMocks.auth.currentUser = { uid: member.id }; mockDb.currentUser = member;
    firebaseMocks.updateDoc.mockRejectedValueOnce(new Error('Profile save failed'));
    await expect(mockDb.updateUser(member.id, { profileImageUrl: '/new-photo' }, { waitForContentSync: false })).rejects.toThrow('Profile save failed');
    expect(mockDb.currentUser.profileImageUrl).toBe(member.profileImageUrl);
    expect(firebaseMocks.getDocs).not.toHaveBeenCalled();
  });

  it('lets only the pinned authenticated moderator remove another author’s review and its reposts', async () => {
    const moderator = profile({ id: 'fsvk8oEyojbDkvSWdM68LdNUGvA3', username: 'teamfilmee' });
    firebaseMocks.auth.currentUser = { uid: moderator.id }; mockDb.currentUser = moderator;
    const copyRef = { path: 'reviews/copy' };
    firebaseMocks.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ userId: 'another-author' }) });
    firebaseMocks.getDocs.mockResolvedValue({ docs: [{ ref: copyRef, data: () => ({ isRetweet: true }) }] });
    await mockDb.deleteReview('original');
    expect(firebaseMocks.batchDelete).toHaveBeenCalledWith(copyRef);
    expect(firebaseMocks.batchCommit).toHaveBeenCalledOnce();
    expect(firebaseMocks.deleteDoc).toHaveBeenCalledOnce();
    expect(firebaseMocks.deleteDoc.mock.calls[0][0].parts).toEqual([{}, 'reviews', 'original']);
    expect(mockDb.currentUser).toEqual(moderator);
  });

  it('does not remove the original when moderated repost cleanup fails', async () => {
    firebaseMocks.auth.currentUser = { uid: 'fsvk8oEyojbDkvSWdM68LdNUGvA3' };
    mockDb.currentUser = profile({ id: firebaseMocks.auth.currentUser.uid });
    firebaseMocks.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ userId: 'another-author' }) });
    firebaseMocks.getDocs.mockResolvedValue({ docs: [{ ref: {}, data: () => ({ isRetweet: true }) }] });
    firebaseMocks.batchCommit.mockRejectedValueOnce(new Error('Cleanup interrupted'));
    await expect(mockDb.deleteReview('original')).rejects.toThrow('Cleanup interrupted');
    expect(firebaseMocks.deleteDoc).not.toHaveBeenCalled();
  });

  it('does not trust a matching handle, cached moderator UID, or isAdmin flag for moderation', async () => {
    firebaseMocks.auth.currentUser = { uid: 'ordinary-member' };
    mockDb.currentUser = profile({ id: 'ordinary-member', username: 'teamfilmee', isAdmin: true });
    firebaseMocks.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ userId: 'another-author' }) });
    await expect(mockDb.deleteReview('original')).rejects.toThrow('Not authorized');
    await expect(mockDb.suspendUser('another-author')).rejects.toThrow('Unauthorized');
    mockDb.currentUser = profile({ id: 'fsvk8oEyojbDkvSWdM68LdNUGvA3', username: 'teamfilmee' });
    await expect(mockDb.suspendUser('another-author')).rejects.toThrow('Unauthorized');
    expect(firebaseMocks.updateDoc).not.toHaveBeenCalled();
  });

  it('restricts suspension/restoration to the moderator and keeps their signed-in profile intact', async () => {
    const moderator = profile({ id: 'fsvk8oEyojbDkvSWdM68LdNUGvA3', username: 'teamfilmee' });
    firebaseMocks.auth.currentUser = { uid: moderator.id }; mockDb.currentUser = moderator;
    await mockDb.suspendUser('another-author');
    await mockDb.unsuspendUser('another-author');
    expect(firebaseMocks.updateDoc.mock.calls.map(call => call[1])).toEqual([{ isSuspended: true }, { isSuspended: false }]);
    expect(mockDb.currentUser).toEqual(moderator);
    await expect(mockDb.suspendUser(moderator.id)).rejects.toThrow('moderation account');
  });

  it('cannot cache or notify a previous account after a direct profile read finishes late',async()=>{
    firebaseMocks.auth.currentUser={uid:'old'};
    let finish!: (value:unknown)=>void;
    firebaseMocks.getDoc.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const request=mockDb.fetchUserProfile('old');
    firebaseMocks.emitAuthState({uid:'new'});
    finish({exists:()=>true,data:()=>profile({id:'old'})});
    expect(await request).toBeNull();
    expect(mockDb.currentUser?.id).not.toBe('old');
    expect(JSON.parse(localStorage.getItem('cachedUser') || 'null')?.id).not.toBe('old');
  });

  it('login resolves current Firebase verification before returning a profile to the form',async()=>{
    const member={uid:'returning',emailVerified:false};
    firebaseMocks.getDoc.mockResolvedValue({exists:()=>true,data:()=>profile({id:member.uid,requiresEmailVerification:true})});
    firebaseMocks.signInWithEmailAndPassword.mockImplementation(async()=>{
      firebaseMocks.emitAuthState(member);
      (member as any).reload.mockImplementation(async()=>{member.emailVerified=true;});
      return {user:member};
    });
    const onUser=vi.fn();subscriptions.push(authSessionService.subscribe(onUser));
    const result=await mockDb.login('member@example.test','password');
    expect(result).toMatchObject({id:member.uid,emailVerified:true});
    expect(onUser).toHaveBeenLastCalledWith(result,expect.objectContaining({phase:'ready',loading:false}));
    expect(mockDb.currentUser).toBe(result);
  });
  it('login does not return an unverified guess when its required server check fails',async()=>{
    const member={uid:'unavailable',emailVerified:false};
    firebaseMocks.getDoc.mockResolvedValue({exists:()=>true,data:()=>profile({id:member.uid,requiresEmailVerification:true})});
    firebaseMocks.signInWithEmailAndPassword.mockImplementation(async()=>{
      firebaseMocks.emitAuthState(member);
      (member as any).reload.mockRejectedValue(new Error('Network unavailable'));
      return {user:member};
    });
    const onUser=vi.fn();subscriptions.push(authSessionService.subscribe(onUser));
    await expect(mockDb.login('member@example.test','password')).rejects.toMatchObject({code:'auth/session-unavailable'});
    expect(onUser).toHaveBeenLastCalledWith(null,expect.objectContaining({phase:'unavailable'}));
  });

});
