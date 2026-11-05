import { commitActivity } from './shared/activityTransaction';
import { deliverActivity } from './utils/activityDelivery';
import { subscribeWithSessionRecovery } from './utils/sessionSubscription';
import { withEmailVerification } from './utils/emailVerification';
import { sendVerificationEmail } from './services/emailVerificationService';
import { signInWithGoogle, type GoogleSignInStage } from './services/googleAuthService';
import { deleteOwnAccount } from './services/accountDeletionService';
import { completeGoogleProfile, type GoogleProfileInput } from './services/googleProfileService';
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    updateEmail,
    sendPasswordResetEmail,
    confirmPasswordReset,
    verifyPasswordResetCode,
    updateProfile
} from "firebase/auth";
import {
    collection,
    doc,
    getDoc,
    getDocFromServer,
    getDocs,
    setDoc,
    addDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    limit as firestoreLimit,
    startAfter,
    documentId,
    onSnapshot,
    Unsubscribe,
    getCountFromServer,
    increment,
    runTransaction,
    writeBatch
} from "firebase/firestore";
import type { Query, DocumentReference } from 'firebase/firestore';
import { auth, db, authPersistenceReady } from "./src/firebase";
import { authSessionService } from "./services/authSessionService";
import { User, Dialog, Movie, UserMovie, MovieInterest, Review, ReviewRatingMode, Notification, Comment, Follow, Report, Prediction } from "./types";
import { getReviewRatingLabel, isValidReviewRating } from './utils/reviewRating';
import {
    EMPTY_PROFILE_STATS,
    pickConfirmedProfileStats,
    ProfileStats,
    ProfileStatsStorage,
    publishFollowerSnapshot,
    readProfileStatsCache,
    resolveProfileCountSources,
    type ProfileCountSources,
    writeProfileStatsCache,
} from "./utils/profileStats";
import { getLibraryMovies, getLibraryStatus, setLibraryStatus, subscribeToLibraryMovies, type LibraryStatus } from "./services/movieLibraryService";
import { isUpcomingInterest } from "./utils/movieRelease";
import { predictionInterestCounts } from './services/predictionInterestCounts';
import { readLocalStorage, removeLocalStorage, writeLocalStorage } from './utils/browserStorage';
import { publishRepostActivity } from './utils/postActivityEvents';
import { deleteCommentWithCount } from './shared/commentLifecycle';
import { watchNotificationActors } from './utils/notificationActivity';
import { syncProfileContent } from './services/profileContentSync';
import { canModerateContent } from './utils/moderation';

// Constants
export const TMDB_API = "/api/tmdb";
// TMDB_KEY is now secured in Firebase Cloud Functions
export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";
export const TMDB_BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";
export const DEFAULT_AVATAR = "https://upload.wikimedia.org/wikipedia/commons/7/7c/Profile_avatar_placeholder_large.png";

const HOME_REALTIME_LIMIT = 30;
const HOME_PAGE_SIZE = 20;

export interface FeedPageCursor {
    id: string;
    createdAt: string;
}

export interface LiveFeedWindow {
    cursor: FeedPageCursor | null;
    hasMore: boolean;
    /** Known originals can render while missing repost originals are resolved. */
    hydrating?: boolean;
}

export interface PaginatedFeedResult {
    dialogs: Dialog[];
    reviews: Review[];
    dialogCursor: FeedPageCursor | null;
    reviewCursor: FeedPageCursor | null;
    hasMoreDialogs: boolean;
    hasMoreReviews: boolean;
    hasMore: boolean;
}

export interface NotificationPageCursor {
    id: string;
    createdAt: string;
}

export interface PaginatedNotificationsResult {
    notifications: Notification[];
    cursor: NotificationPageCursor | null;
    hasMore: boolean;
}

export type UserStatsResult = ProfileStats & { isPartial: boolean; isLoading?: boolean };

const getProfileStatsStorage = (): ProfileStatsStorage | null => {
    try {
        return typeof window === 'undefined' ? null : window.localStorage;
    } catch {
        return null;
    }
};

const cursorFromPost = (post: Dialog | Review | undefined): FeedPageCursor | null => (
    post?.id && post.createdAt ? { id: post.id, createdAt: post.createdAt } : null
);

const chunkValues = <T,>(values: T[], size = 30): T[][] => {
    const chunks: T[][] = [];
    for (let index = 0; index < values.length; index += size) {
        chunks.push(values.slice(index, index + size));
    }
    return chunks;
};

const mergeUniquePosts = <T extends RepostablePost>(posts: T[]): T[] => Array.from(
    new Map(posts.map(post => [post.id, post])).values(),
).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || b.id.localeCompare(a.id));

type RepostablePost = Dialog | Review;

function belongsToProfileActivity(post: RepostablePost, collectionName: 'dialogs' | 'reviews', userId: string, username?: string): boolean {
    if (post.isRetweet) {
        return post.retweetedByUserId === userId
            || Boolean(username && !post.retweetedByUserId && post.retweetedByUsername === username);
    }
    const authorUsername = collectionName === 'dialogs' ? (post as Dialog).username : (post as Review).userUsername;
    return post.userId === userId || Boolean(username && !post.userId && authorUsername === username);
}

/** Keep original content/engagement live while preserving a repost's feed position. */
function hydrateRepostCopies<T extends RepostablePost>(posts: T[]): T[] {
    const originals = new Map(posts.filter(post => !post.isRetweet).map(post => [post.id, post]));

    return posts.map((post) => {
        if (!post.isRetweet || !post.originalId) return post;
        const original = originals.get(post.originalId) as T | undefined;
        if (!original) return post;

        return {
            ...post,
            ...original,
            id: post.id,
            createdAt: post.createdAt,
            isRetweet: true,
            originalId: post.originalId,
            userId: original.userId,
            originalAuthorId: original.userId,
            retweetedBy: post.retweetedBy,
            retweetedByUsername: post.retweetedByUsername,
            retweetedByUserId: post.retweetedByUserId,
        } as T;
    });
}

async function hydrateMissingRepostCopies<T extends RepostablePost>(
    collectionName: 'dialogs' | 'reviews',
    posts: T[]
): Promise<T[]> {
    const hydrated = hydrateRepostCopies(posts);
    const originals = new Map(posts.filter(post => !post.isRetweet).map(post => [post.id, post]));
    const missingOriginals = new Map<string, Promise<T | null>>();

    const resolved = await Promise.all(hydrated.map(async (post): Promise<T | null> => {
        if (!post.isRetweet || !post.originalId) return post;
        if (originals.has(post.originalId)) return post;
        // Even a fully populated copy can outlive its original. Resolve missing
        // originals once per snapshot so deleted posts cannot return as reposts.
        let lookup = missingOriginals.get(post.originalId);
        if (!lookup) {
            lookup = getDoc(doc(db, collectionName, post.originalId)).then(snapshot => (
                snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } as T : null
            ));
            missingOriginals.set(post.originalId, lookup);
        }
        const original = await lookup;
        if (!original) return null;

        return {
            ...post,
            ...original,
            id: post.id,
            createdAt: post.createdAt,
            isRetweet: true,
            originalId: post.originalId,
            userId: original.userId,
            originalAuthorId: original.userId,
            retweetedBy: post.retweetedBy,
            retweetedByUsername: post.retweetedByUsername,
            retweetedByUserId: post.retweetedByUserId,
        } as T;
    }));
    return resolved.filter(post => post !== null) as T[];
}

/** Match the complete user-scoped count queries; reveal sorted Activity in UI batches.
 * Single-field queries need no composite indexes and retain older undated posts.
 */
function subscribeToProfileActivity<T extends RepostablePost>(
    collectionName: 'dialogs' | 'reviews', userId: string, username: string | undefined,
    callback: (posts: T[]) => void, onError?: (error: Error) => void,
): Unsubscribe {
    const scopes = [where('userId', '==', userId)];
    if (username) scopes.push(where(collectionName === 'dialogs' ? 'username' : 'userUsername', '==', username));
    const postsByScope: Array<T[] | null> = scopes.map(() => null);
    let active = true;
    let failed = false;
    let sequence = 0;
    const unsubscribes = scopes.map((scope, index) => onSnapshot(query(collection(db, collectionName), scope), snapshot => {
        if (!active || failed) return;
        postsByScope[index] = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as T));
        if (postsByScope.some(posts => posts === null)) return;
        const posts = mergeUniquePosts(postsByScope.flatMap(posts => posts ?? [])
            .filter(post => belongsToProfileActivity(post, collectionName, userId, username)));
        const currentSequence = ++sequence;
        void hydrateMissingRepostCopies(collectionName, posts).then(hydrated => {
            if (active && !failed && currentSequence === sequence) callback(hydrated);
        }).catch(error => {
            if (active && !failed && currentSequence === sequence) onError?.(error);
        });
    }, error => {
        if (!active || failed) return;
        failed = true;
        sequence += 1;
        onError?.(error);
    }));
    return () => {
        active = false;
        sequence += 1;
        unsubscribes.forEach(unsubscribe => unsubscribe());
    };
}

function subscribeToHydratedFeed<T extends RepostablePost>(
    collectionName: 'dialogs' | 'reviews',
    feedQuery: Query,
    callback: (posts: T[], window?: LiveFeedWindow) => void,
    onError?: (error: Error) => void,
): Unsubscribe {
    let active = true;
    let sequence = 0;
    const unsubscribe = onSnapshot(feedQuery, snapshot => {
        const currentSequence = ++sequence;
        const posts = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as T));
        if (!active) return;
        const window = { cursor: cursorFromPost(posts.at(-1)), hasMore: posts.length === HOME_REALTIME_LIMIT };
        const originalIds = new Set(posts.filter(post => !post.isRetweet).map(post => post.id));
        const needsHydration = posts.some(post => post.isRetweet && post.originalId && !originalIds.has(post.originalId));
        const ready = hydrateRepostCopies(posts).filter(post => !post.isRetweet || !post.originalId || originalIds.has(post.originalId));
        if (!needsHydration) {
            callback(ready, window);
            return;
        }
        // Never let a secondary original lookup hold back authoritative posts.
        // Unverified reposts stay hidden so deleted originals cannot reappear.
        if (ready.length > 0) callback(ready, { ...window, hydrating: true });
        void hydrateMissingRepostCopies(collectionName, posts).then(hydrated => {
            if (active && currentSequence === sequence) callback(hydrated, window);
        }).catch(error => {
            if (!active || currentSequence !== sequence) return;
            console.error(`Failed to resolve ${collectionName} feed:`, error);
            onError?.(error);
        });
    }, error => {
        if (!active) return;
        sequence += 1;
        onError?.(error);
    });
    return () => {
        active = false;
        sequence += 1;
        unsubscribe();
    };
}

type UserCallback = (user: User | null) => void;

// A queued review is visible through Firestore's local snapshot before server acknowledgement.
export interface ReviewSaveOptions {
    existingReview?: Review;
    onQueued?: (review: Review) => void;
}

class FirebaseStorage {
    currentUser: User | null = null;
    private listeners: UserCallback[] = [];
    private profileSequence = 0;

    constructor() {
        // A profile cache is usable only for the restored Firebase identity.
        const cached = readLocalStorage('cachedUser');
        if (cached) {
            try {
                const profile = JSON.parse(cached);
                if (profile?.id === auth.currentUser?.uid) this.currentUser = withEmailVerification(profile, auth.currentUser);
            } catch (e) {
                // Error handled silently
            }
        }

        // Keep the listener to update state in real-time
        onAuthStateChanged(auth, async (firebaseUser) => {
            ++this.profileSequence;
            if (firebaseUser) {
                // If we have a firebase user but local state doesn't match or is outdated
                if (!this.currentUser || this.currentUser.id !== firebaseUser.uid) {
                    this.currentUser = null;
                    this.notifyListeners();
                    await this.fetchUserProfile(firebaseUser.uid);
                } else {
                    // Even if current user is same, notify listeners
                    this.notifyListeners();
                }
            } else {
                // Firebase emits this after restoring local auth state, so null is a
                // definitive signed-out session rather than a connectivity signal.
                this.currentUser = null;
                removeLocalStorage('cachedUser');
                this.notifyListeners();
            }
        });
    }

    // --- Subscription Method ---
    onUserChange(callback: UserCallback) {
        this.listeners.push(callback);
        // Invoke immediately with current state
        callback(this.currentUser);
        return () => {
            this.listeners = this.listeners.filter(cb => cb !== callback);
        };
    }

    private notifyListeners() {
        this.listeners.forEach(cb => cb(this.currentUser));
    }

    // --- Auth Methods ---
    async fetchUserProfile(uid: string): Promise<User | null> {
        const account = auth.currentUser, sequence = ++this.profileSequence;
        if (account?.uid !== uid) return null;
        const current = () => auth.currentUser === account && sequence === this.profileSequence;
        try {
            const userDoc = await getDoc(doc(db, "users", uid));
            if (!current()) return null;
            if (userDoc.exists()) {
                const userData = userDoc.data() as User;

                // Auto-promote specific email to Admin
                let isAdmin = userData.isAdmin || false;
                if (userData.email?.toLowerCase() === "harrykumar.ghai@gmail.com" && !isAdmin) {
                    console.log('[mockDb] Auto-promoting user to Admin:', userData.email);
                    isAdmin = true;
                    updateDoc(doc(db, "users", uid), { isAdmin: true }).catch(e => console.error("Failed to persist admin role", e));
                }

                if (userData.isSuspended) {
                    console.warn("User is suspended:", uid);
                    this.currentUser = null;
                    removeLocalStorage('cachedUser');
                    this.notifyListeners();
                    return null;
                }

                this.currentUser = withEmailVerification({
                    ...userData,
                    id: uid,
                    isAdmin: isAdmin
                }, auth.currentUser);
                writeLocalStorage('cachedUser', JSON.stringify(this.currentUser));
                this.notifyListeners();
                return this.currentUser;
            }
            if (auth.currentUser?.uid === uid) {
                const recovery = await authSessionService.getCurrentUser();
                if (recovery?.accountDeletionPending && recovery.id === uid && current()) {
                    this.currentUser = recovery;
                    writeLocalStorage('cachedUser', JSON.stringify(recovery));
                    this.notifyListeners();
                    authSessionService.publishAuthenticatedProfile(recovery);
                    return recovery;
                }
            }
        } catch (e) {
            // Error handled silently
        }
        return null;
    }

    async login(identifier: string, password?: string): Promise<User> {
        if (!password) throw new Error("Password required");

        let email = identifier;
        if (!identifier.includes("@")) {
            const q = query(collection(db, "users"), where("username", "==", identifier));
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) {
                email = querySnapshot.docs[0].data().email || "";
            } else {
                throw new Error("Username not found");
            }
        }

        await authPersistenceReady;
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        await this.fetchUserProfile(userCredential.user.uid);
        const user = await authSessionService.getCurrentUser();
        if (auth.currentUser !== userCredential.user) throw new Error('Your sign-in session changed. Please try again.');
        if (!user) throw new Error("User profile missing or suspended");
        this.currentUser = user;
        this.notifyListeners();
        return user;
    }

    async loginWithGoogle(onProgress?: (stage: GoogleSignInStage) => void): Promise<User> {
        const user = await signInWithGoogle(onProgress);
        if (auth.currentUser?.uid !== user.id) throw new Error('Your sign-in session changed. Please try again.');
        ++this.profileSequence;
        this.currentUser = user;
        writeLocalStorage('cachedUser', JSON.stringify(user));
        this.notifyListeners();
        return user;
    }

    async completeGoogleProfile(input: GoogleProfileInput): Promise<User> {
        const user = await completeGoogleProfile(input);
        if (auth.currentUser?.uid !== user.id) throw new Error('Your sign-in session changed. Please try again.');
        ++this.profileSequence;
        this.currentUser = user;
        writeLocalStorage('cachedUser', JSON.stringify(user));
        this.notifyListeners();
        // Existing Google members may already have posts. Their acknowledged
        // profile save is immediate; historical identity/avatar sync is optional.
        void this.syncUserData(user.id).catch(() => {});
        return user;
    }

    async register(data: Partial<User> & { password: string }): Promise<User> {
        if (!data.email || !data.password) throw new Error("Email and password required");

        if (data.username) {
            const q = query(collection(db, "users"), where("username", "==", data.username));
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) throw Object.assign(new Error("Username taken"), { code: "signup/username-taken" });
        }

        const email = data.email.trim().toLowerCase();
        await authPersistenceReady;
        const userCredential = await createUserWithEmailAndPassword(auth, email, data.password);
        const uid = userCredential.user.uid;

        const newUser: User = {
            id: uid,
            username: data.username || `user_${uid.substring(0, 5)}`,
            displayName: data.displayName || "New User",
            email,
            bio: data.bio || "",
            profileImageUrl: data.profileImageUrl || DEFAULT_AVATAR,
            isProfileSetup: true,
            requiresEmailVerification: true,
            isAdmin: false,
            badgeEligibleReviewCount: 0,
        };

        await setDoc(doc(db, "users", uid), newUser);
        if (auth.currentUser !== userCredential.user) throw new Error('Your sign-in session changed. Please try again.');
        // The Firestore profile above is required. These independent Auth requests
        // must not keep the signup form busy or delay one another. The verification
        // screen shows delivery progress and safely retries a failed send.
        void updateProfile(userCredential.user, { displayName: newUser.displayName }).catch(() => {});
        void sendVerificationEmail(userCredential.user).catch(() => {});
        const pendingProfile = withEmailVerification(newUser, userCredential.user);
        ++this.profileSequence;
        this.currentUser = pendingProfile;
        writeLocalStorage('cachedUser', JSON.stringify(this.currentUser));
        this.notifyListeners();
        authSessionService.publishAuthenticatedProfile(this.currentUser, { newAccount: true });
        return pendingProfile;
    }

    async logout() {
        const userId = this.currentUser?.id || auth.currentUser?.uid || null;
        await signOut(auth);
        this.currentUser = null;
        removeLocalStorage('cachedUser');
        // Clear home feed cache so new users don't see stale data
        const { homeFeedStore } = await import('./utils/homeFeedStore');
        const { draftStore } = await import('./utils/draftStore');
        await homeFeedStore.clearCache(userId);
        if (userId) draftStore.clearUser(userId);
        this.notifyListeners();
    }

    async getMe(): Promise<User | null> {
        // Only the restored, matching Firebase account can use this profile.
        if (this.currentUser && auth.currentUser?.uid === this.currentUser.id) return this.currentUser;

        // 2. Wait for Firebase Auth to initialize
        await auth.authStateReady();

        // 3. Check if there is a firebase user
        const firebaseUser = auth.currentUser;
        if (!firebaseUser) {
            this.currentUser = null;
            this.notifyListeners();
            return null;
        }

        // 4. Fetch fresh profile
        return await this.fetchUserProfile(firebaseUser.uid);
    }

    async updateUser(id: string, updates: Partial<User>, options: { waitForContentSync?: boolean } = {}): Promise<User> {
        if (!auth.currentUser) throw new Error("Unauthorized");
        if (auth.currentUser.uid !== id && !this.currentUser?.isAdmin) throw new Error("Unauthorized");

        const userRef = doc(db, "users", id);
        await updateDoc(userRef, updates);

        let updatedTargetUser: User;
        if (this.currentUser?.id === id) {
            ++this.profileSequence;
            this.currentUser = { ...this.currentUser, ...updates };
            updatedTargetUser = this.currentUser;
            writeLocalStorage('cachedUser', JSON.stringify(this.currentUser));
            this.notifyListeners();
            authSessionService.publishAuthenticatedProfile(this.currentUser);
        } else {
            const updatedTargetSnapshot = await getDoc(userRef);
            if (!updatedTargetSnapshot.exists()) throw new Error("User not found after update");
            updatedTargetUser = { ...updatedTargetSnapshot.data(), id } as User;

            if (auth.currentUser.uid === id) {
                this.currentUser = updatedTargetUser;
                writeLocalStorage('cachedUser', JSON.stringify(updatedTargetUser));
                this.notifyListeners();
                authSessionService.publishAuthenticatedProfile(updatedTargetUser);
            }
        }

        if (updates.profileImageUrl || updates.verificationBadge !== undefined) {
            const sync = syncProfileContent(updatedTargetUser);
            if (options.waitForContentSync !== false) await sync;
        }

        return updatedTargetUser;
    }

    async isUsernameTaken(username: string): Promise<boolean> {
        const q = query(collection(db, "users"), where("username", "==", username));
        const querySnapshot = await getDocs(q);
        return !querySnapshot.empty;
    }

    async updateUserTheme(userId: string, theme: 'dark' | 'light'): Promise<void> {
        if (!auth.currentUser || auth.currentUser.uid !== userId) throw new Error("Unauthorized");

        await this.updateUser(userId, { theme });
    }
    async updateUsername(userId: string, newUsername: string, newDisplayName: string): Promise<void> {
        if (!auth.currentUser || auth.currentUser.uid !== userId) throw new Error("Unauthorized");

        // Fetch fresh user data to ensure we have the correct old username
        const userDoc = await getDoc(doc(db, "users", userId));
        if (!userDoc.exists()) throw new Error("User not found");

        const userData = userDoc.data() as User;
        const oldUsername = userData.username;

        console.log('[mockDb] updateUsername called', { userId, oldUsername, newUsername });

        // Check uniqueness if username changed
        if (oldUsername !== newUsername) {
            const q = query(collection(db, "users"), where("username", "==", newUsername));
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) throw new Error("Username already taken");
        }

        await this.updateUser(userId, {
            username: newUsername,
            displayName: newDisplayName
        });

        // Propagate changes to Dialogs
        console.log('[mockDb] Propagating username change to dialogs for userId', userId);

        // 1. Find dialogs by userId
        const dialogsByUserIdQ = query(collection(db, "dialogs"), where("userId", "==", userId));
        const dialogsByUserIdSnap = await getDocs(dialogsByUserIdQ);

        let dialogsToUpdate = dialogsByUserIdSnap.docs;

        // 2. Find legacy dialogs by oldUsername (if exists)
        if (oldUsername) {
            const dialogsByUsernameQ = query(collection(db, "dialogs"), where("username", "==", oldUsername));
            const dialogsByUsernameSnap = await getDocs(dialogsByUsernameQ);

            // Merge results
            const existingIds = new Set(dialogsToUpdate.map(d => d.id));
            dialogsByUsernameSnap.docs.forEach(d => {
                if (!existingIds.has(d.id)) {
                    dialogsToUpdate.push(d);
                }
            });
        }

        console.log(`[mockDb] Found ${dialogsToUpdate.length} dialogs to update`);
        const dialogUpdates = dialogsToUpdate.map(d => updateDoc(d.ref, {
            username: newUsername,
            user: newDisplayName
        }));
        await Promise.all(dialogUpdates);
        console.log('[mockDb] Dialogs updated');

        // Propagate to Reviews
        // 1. Find reviews by userId
        const reviewsByUserIdQ = query(collection(db, "reviews"), where("userId", "==", userId));
        const reviewsByUserIdSnap = await getDocs(reviewsByUserIdQ);

        let reviewsToUpdate = reviewsByUserIdSnap.docs;

        // 2. Find legacy reviews by oldUsername
        if (oldUsername) {
            const reviewsByUsernameQ = query(collection(db, "reviews"), where("userUsername", "==", oldUsername));
            const reviewsByUsernameSnap = await getDocs(reviewsByUsernameQ);

            // Merge results
            const existingIds = new Set(reviewsToUpdate.map(d => d.id));
            reviewsByUsernameSnap.docs.forEach(d => {
                if (!existingIds.has(d.id)) {
                    reviewsToUpdate.push(d);
                }
            });
        }

        console.log(`[mockDb] Found ${reviewsToUpdate.length} reviews to update`);
        const reviewUpdates = reviewsToUpdate.map(d => updateDoc(d.ref, {
            userUsername: newUsername,
            userDisplayName: newDisplayName
        }));
        await Promise.all(reviewUpdates);
        console.log('[mockDb] Reviews updated');

        // Propagate to Comments
        const commentsByUserIdQ = query(collection(db, "comments"), where("userId", "==", userId));
        const commentsByUserIdSnap = await getDocs(commentsByUserIdQ);

        let commentsToUpdate = commentsByUserIdSnap.docs;

        if (oldUsername) {
            const commentsByUsernameQ = query(collection(db, "comments"), where("username", "==", oldUsername));
            const commentsByUsernameSnap = await getDocs(commentsByUsernameQ);

            // Merge results to avoid duplicates
            const existingIds = new Set(commentsToUpdate.map(d => d.id));
            commentsByUsernameSnap.docs.forEach(d => {
                if (!existingIds.has(d.id)) {
                    commentsToUpdate.push(d);
                }
            });
        }

        console.log(`[mockDb] Found ${commentsToUpdate.length} comments to update`);

        const commentUpdates = commentsToUpdate.map(d => updateDoc(d.ref, {
            username: newUsername,
            user: newDisplayName
        }));
        await Promise.all(commentUpdates);
        console.log('[mockDb] Comments updated');
    }

    async syncUserData(userId: string): Promise<void> {
        if (!auth.currentUser) throw new Error("Unauthorized");
        if (auth.currentUser.uid !== userId && !this.currentUser?.isAdmin) throw new Error("Unauthorized");

        const userDoc = await getDoc(doc(db, "users", userId));
        if (!userDoc.exists()) throw new Error("User not found");
        const userData = userDoc.data() as User;

        console.log('[mockDb] Syncing user data for', userId, userData.username);

        // 1. Sync Dialogs
        const dialogsQ = query(collection(db, "dialogs"), where("userId", "==", userId));
        const dialogsSnap = await getDocs(dialogsQ);
        const dialogUpdates = dialogsSnap.docs.filter(d => !d.data().isRetweet).map(d => updateDoc(d.ref, {
            username: userData.username,
            user: userData.displayName,
            userAvatar: userData.profileImageUrl,
            userVerificationBadge: userData.verificationBadge || null
        }));
        await Promise.all(dialogUpdates);

        // 2. Sync Reviews
        const reviewsQ = query(collection(db, "reviews"), where("userId", "==", userId));
        const reviewsSnap = await getDocs(reviewsQ);
        const reviewUpdates = reviewsSnap.docs.filter(d => !d.data().isRetweet).map(d => updateDoc(d.ref, {
            userUsername: userData.username,
            userDisplayName: userData.displayName,
            userAvatar: userData.profileImageUrl,
            userVerificationBadge: userData.verificationBadge || null
        }));
        await Promise.all(reviewUpdates);

        // 3. Sync Comments
        const commentsQ = query(collection(db, "comments"), where("userId", "==", userId));
        const commentsSnap = await getDocs(commentsQ);
        const commentUpdates = commentsSnap.docs.map(d => updateDoc(d.ref, {
            username: userData.username,
            user: userData.displayName,
            userAvatar: userData.profileImageUrl
        }));
        await Promise.all(commentUpdates);

        console.log('[mockDb] Sync complete');
    }

    async syncAllUsers(onProgress?: (current: number, total: number, username: string) => void): Promise<{ synced: number; errors: number }> {
        if (!auth.currentUser || !this.currentUser?.isAdmin) throw new Error("Admin only");

        console.log('[mockDb] Starting bulk sync of all users...');

        const usersSnap = await getDocs(collection(db, "users"));
        const total = usersSnap.size;
        let synced = 0;
        let errors = 0;

        for (const userDoc of usersSnap.docs) {
            const userData = userDoc.data() as User;
            const userId = userDoc.id;

            if (onProgress) {
                onProgress(synced + errors + 1, total, userData.username || 'unknown');
            }

            if (!userData.username) {
                console.log(`[mockDb] Skipping user ${userId} - no username`);
                errors++;
                continue;
            }

            try {
                // Sync Dialogs
                const dialogsQ = query(collection(db, "dialogs"), where("userId", "==", userId));
                const dialogsSnap = await getDocs(dialogsQ);
                await Promise.all(dialogsSnap.docs.filter(d => !d.data().isRetweet).map(d => updateDoc(d.ref, {
                    username: userData.username,
                    user: userData.displayName,
                    userAvatar: userData.profileImageUrl,
                    userVerificationBadge: userData.verificationBadge || null
                })));

                // Sync Reviews
                const reviewsQ = query(collection(db, "reviews"), where("userId", "==", userId));
                const reviewsSnap = await getDocs(reviewsQ);
                await Promise.all(reviewsSnap.docs.filter(d => !d.data().isRetweet).map(d => updateDoc(d.ref, {
                    userUsername: userData.username,
                    userDisplayName: userData.displayName,
                    userAvatar: userData.profileImageUrl,
                    userVerificationBadge: userData.verificationBadge || null
                })));

                // Sync Comments
                const commentsQ = query(collection(db, "comments"), where("userId", "==", userId));
                const commentsSnap = await getDocs(commentsQ);
                await Promise.all(commentsSnap.docs.map(d => updateDoc(d.ref, {
                    username: userData.username,
                    user: userData.displayName,
                    userAvatar: userData.profileImageUrl
                })));

                synced++;
                console.log(`[mockDb] Synced user @${userData.username} (${synced}/${total})`);
            } catch (error) {
                console.error(`[mockDb] Error syncing user ${userId}:`, error);
                errors++;
            }
        }

        console.log(`[mockDb] Bulk sync complete. Synced: ${synced}, Errors: ${errors}`);
        return { synced, errors };
    }

    async updateUserEmail(newEmail: string): Promise<void> {
        if (!auth.currentUser) throw new Error("Not logged in");

        // Firebase Auth owns email uniqueness. A Firestore profile may remain
        // after an operator deletes its Auth user and must not reserve an email.
        newEmail = newEmail.trim().toLowerCase();
        try {
            await updateEmail(auth.currentUser, newEmail);
        } catch (error: any) {
            if (error.code === 'auth/requires-recent-login') {
                throw new Error("For security, please log out and log in again to change your email.");
            }
            throw error;
        }

        // Update the profile only after Firebase accepts the new email.
        await this.updateUser(auth.currentUser.uid, { email: newEmail });
    }

    async sendPasswordReset(email: string): Promise<void> {
        try {
            await sendPasswordResetEmail(auth, email);
        } catch (error: any) {
            console.error("Error sending password reset email:", error);
            throw new Error(error.message || "Failed to send password reset email");
        }
    }

    async verifyResetCode(code: string): Promise<string> {
        try {
            return await verifyPasswordResetCode(auth, code);
        } catch (error: any) {
            console.error("Error verifying reset code:", error);
            throw new Error(error.message || "Invalid or expired reset code");
        }
    }

    async confirmPasswordReset(code: string, newPassword: string): Promise<void> {
        try {
            await confirmPasswordReset(auth, code, newPassword);
        } catch (error: any) {
            console.error("Error confirming password reset:", error);
            throw new Error(error.message || "Failed to reset password");
        }
    }

    async deleteAccount(password: string, onProgress?: (message: string) => void): Promise<void> {
        const userId = auth.currentUser?.uid;
        if (!userId) throw new Error("Not logged in");
        await deleteOwnAccount(password, onProgress);
        // Only clear local state after Firebase Auth confirms deletion.
        await this.logout();
    }

    // --- Storage Methods ---

    async uploadImage(file: File, path: string): Promise<string> {
        const { uploadSparkImage } = await import('./services/sparkMediaService');
        return uploadSparkImage(file, path);
    }

    // --- Dialog Methods ---

    async getDialogs(): Promise<Dialog[]> {
        const q = query(
            collection(db, "dialogs"),
            orderBy("createdAt", "desc"),
            orderBy(documentId(), "desc"),
            firestoreLimit(HOME_REALTIME_LIMIT),
        );
        const querySnapshot = await getDocs(q);
        const dialogs = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Dialog));
        return hydrateRepostCopies(dialogs);
    }

    async getDialog(id: string): Promise<Dialog | null> {
        try {
            const docRef = doc(db, "dialogs", id);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                return { id: docSnap.id, ...docSnap.data() } as Dialog;
            }
        } catch (e) {
            console.error("Error fetching dialog:", e);
        }
        return null;
    }

    /** User-scoped read with a username fallback; sort before applying the requested limit. */
    async getUserDialogs(userId: string, username: string, resultLimit = 30): Promise<Dialog[]> {
        const safeLimit = Math.max(1, Math.min(resultLimit, 30));
        const [byUserId, byUsername] = await Promise.all([
            getDocs(query(
                collection(db, "dialogs"),
                where("userId", "==", userId),
            )),
            getDocs(query(
                collection(db, "dialogs"),
                where("username", "==", username),
            )),
        ]);
        const posts = [...byUserId.docs, ...byUsername.docs]
            .map(item => ({ id: item.id, ...item.data() } as Dialog))
            .filter(post => belongsToProfileActivity(post, 'dialogs', userId, username));
        return hydrateMissingRepostCopies('dialogs', mergeUniquePosts(posts).slice(0, safeLimit));
    }

    subscribeToUserDialogs(
        userId: string,
        username: string,
        callback: (dialogs: Dialog[]) => void,
        onError?: (error: Error) => void,
    ): Unsubscribe {
        return subscribeToProfileActivity('dialogs', userId, username, callback, onError);
    }

    /** Older repost copies kept the author's UID, so the normal profile scopes miss them. */
    subscribeToLegacyReposts(
        collectionName: 'dialogs' | 'reviews',
        userId: string,
        username: string,
        callback: (posts: (Dialog | Review)[]) => void,
        onError?: (error: Error) => void,
    ): Unsubscribe {
        // Single-field equality queries use Firestore's automatic indexes. Legacy
        // copies are sorted after merging because they lack the newer
        // reposter-owned userId needed by the normal profile UID query.
        const scopes = [where('retweetedByUserId', '==', userId), where('retweetedByUsername', '==', username)];
        const postsByScope: Array<RepostablePost[] | null> = [null, null];
        let active = true;
        let sequence = 0;
        const unsubscribes = scopes.map((scope, index) => onSnapshot(query(collection(db, collectionName), scope), snapshot => {
            if (!active) return;
            postsByScope[index] = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as RepostablePost));
            if (postsByScope.some(posts => posts === null)) return;
            const raw = mergeUniquePosts(postsByScope.flatMap(posts => posts ?? []).filter(post => post.isRetweet
                && (post.retweetedByUserId === userId
                    || (!post.retweetedByUserId && post.retweetedByUsername === username))));
            const currentSequence = ++sequence;
            void hydrateMissingRepostCopies(collectionName, raw).then(posts => {
                if (active && currentSequence === sequence) callback(posts);
            }).catch(error => {
                if (active && currentSequence === sequence) onError?.(error instanceof Error ? error : new Error('Legacy reposts unavailable'));
            });
        }, error => {
            if (active) onError?.(error);
        }));
        return () => {
            active = false;
            sequence += 1;
            unsubscribes.forEach(unsubscribe => unsubscribe());
        };
    }

    subscribeToDialogs(callback: (dialogs: Dialog[], window?: LiveFeedWindow) => void, onError?: (error: Error) => void): Unsubscribe {
        const q = query(
            collection(db, "dialogs"),
            orderBy("createdAt", "desc"),
            orderBy(documentId(), "desc"),
            firestoreLimit(HOME_REALTIME_LIMIT),
        );
        return subscribeToHydratedFeed('dialogs', q, callback, onError);
    }

    /**
     * Create mention notifications for @mentions in text
     * @param text - The text containing @mentions
     * @param postId - ID of the post (dialog or review)
     * @param contentType - Type of post ('dialog' or 'review')
     * @param postText - Snippet of the post text for notification preview
     */
    private async createMentionNotifications(
        text: string,
        postId: string,
        contentType: 'dialog' | 'review',
        postText: string
    ): Promise<void> {
        if (!this.currentUser) return;

        // Dynamic import to avoid circular dependencies
        const { extractMentions } = await import('./utils/mentionUtils');
        const mentions = extractMentions(text);

        if (mentions.length === 0) return;

        console.log('[mockDb] Processing mentions:', mentions);

        for (const username of mentions) {
            // Skip if user is mentioning themselves
            if (username.toLowerCase() === this.currentUser.username.toLowerCase()) {
                continue;
            }

            try {
                const mentionedUser = await this.getUserByUsername(username);
                if (!mentionedUser) {
                    console.log(`[mockDb] Mentioned user @${username} not found, skipping`);
                    continue;
                }

                const notification: Omit<Notification, 'id'> = {
                    recipientId: mentionedUser.id,
                    senderId: this.currentUser.id,
                    senderName: this.currentUser.displayName,
                    senderUsername: this.currentUser.username,
                    senderAvatar: this.currentUser.profileImageUrl,
                    type: 'mention',
                    postId: postId,
                    contentType: contentType,
                    postText: postText.substring(0, 50),
                    createdAt: new Date().toISOString(),
                    read: false
                };

                await addDoc(collection(db, "notifications"), notification);
                console.log(`[mockDb] Mention notification created for @${username}`);
            } catch (error) {
                console.error(`[mockDb] Failed to create mention notification for @${username}:`, error);
            }
        }
    }

    async createDialog(text: string, imageUrl?: string, videoData?: any, movieTags?: any[]): Promise<Dialog> {
        if (!this.currentUser) throw new Error("Not logged in");

        // Posting a Dialog must not wait on a second, unrelated Firestore
        // request. The active session is the source used for review authors as
        // well and prevents the composer from getting stuck when that read is
        // slow or temporarily unavailable.
        const currentBadge = this.currentUser.verificationBadge || null;

        const dialogData = {
            userId: this.currentUser.id,
            user: this.currentUser.displayName,
            username: this.currentUser.username,
            userAvatar: this.currentUser.profileImageUrl,
            userVerificationBadge: currentBadge,
            text,
            imageUrl: imageUrl || null,
            videoUrl: videoData?.videoUrl || null,
            videoStartTime: videoData?.videoStartTime || 0,
            videoEndTime: videoData?.videoEndTime || 0,
            movieTags: movieTags || [],
            createdAt: new Date().toISOString(),
            likes: 0,
            likedBy: [],
            comments: 0,
            reposts: 0,
            repostedBy: [],
            ...(movieTags?.length ? { tmdbRefreshedAt: new Date().toISOString() } : {})
        };

        const docRef = await addDoc(collection(db, "dialogs"), dialogData);

        // A Dialog is published as soon as its document is written. Mention
        // lookups can take longer and must not keep the composer in a posting
        // state or encourage the author to submit a duplicate.
        void this.createMentionNotifications(text, docRef.id, 'dialog', text)
            .catch((error) => {
                console.error("Dialog posted, but mention notifications could not be created:", error);
            });

        void import('./utils/predictAnalytics').then(({predictFollowup})=>predictFollowup('discussion',dialogData.userId,docRef.id)).catch(()=>{});
        return { id: docRef.id, ...dialogData } as Dialog;
    }

    /**
     * Create a dialog post from a revealed prediction
     */
    async createDialogFromPrediction(prediction: Prediction): Promise<Dialog> {
        if (!this.currentUser) throw new Error("Not logged in");
        if (prediction.status !== 'revealed') throw new Error("Can only post revealed predictions");

        // Fetch fresh user data
        const userDoc = await getDoc(doc(db, "users", this.currentUser.id));
        const freshUserData = userDoc.exists() ? userDoc.data() : null;
        const currentBadge = freshUserData?.verificationBadge || this.currentUser.verificationBadge || null;

        const dialogData = {
            userId: this.currentUser.id,
            user: this.currentUser.displayName,
            username: this.currentUser.username,
            userAvatar: this.currentUser.profileImageUrl,
            userVerificationBadge: currentBadge,
            text: prediction.predictionText,
            imageUrl: null,
            videoUrl: null,
            movieTags: [],
            createdAt: new Date().toISOString(),
            likes: 0,
            likedBy: [],
            comments: 0,
            reposts: 0,
            repostedBy: [],
            // Prediction-specific fields
            isPrediction: true,
            predictionMovie: {
                id: prediction.movieId,
                title: prediction.movieTitle,
                poster: prediction.moviePoster || null,
                mediaType: prediction.mediaType || 'movie'
            },
            tmdbRefreshedAt: prediction.tmdbRefreshedAt || prediction.createdAt
        };

        const docRef = await addDoc(collection(db, "dialogs"), dialogData);

        // Mark prediction as posted
        await updateDoc(doc(db, "predictions", prediction.id), {
            linkedDialogId: docRef.id
        });

        return { id: docRef.id, ...dialogData } as Dialog;
    }

    private async removeModeratedReposts(collectionName: 'dialogs' | 'reviews', originalId: string): Promise<void> {
        if (!canModerateContent(auth.currentUser?.uid) || this.currentUser?.id !== auth.currentUser?.uid) return;
        const copies = await getDocs(query(collection(db, collectionName), where('originalId', '==', originalId)));
        const reposts = copies.docs.filter(copy => copy.data().isRetweet === true);
        for (const group of chunkValues(reposts, 400)) {
            const batch = writeBatch(db);
            group.forEach(copy => batch.delete(copy.ref));
            await batch.commit();
        }
    }

    async deleteDialog(id: string): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");
        const ref = doc(db, "dialogs", id);
        const snapshot = await getDoc(ref);
        if (!snapshot.exists()) return;
        await this.removeModeratedReposts('dialogs', id);
        await deleteDoc(ref);
    }

    async updateDialog(id: string, text: string, imageUrl?: string | null, videoData?: any, movieTags?: any[]): Promise<Dialog> {
        const ref = doc(db, "dialogs", id);
        const updates: any = { text };

        if (imageUrl !== undefined) {
            updates.imageUrl = imageUrl;
        }

        if (videoData) {
            if (videoData.videoUrl !== undefined) updates.videoUrl = videoData.videoUrl;
            if (videoData.videoStartTime !== undefined) updates.videoStartTime = videoData.videoStartTime;
            if (videoData.videoEndTime !== undefined) updates.videoEndTime = videoData.videoEndTime;
        }

        if (movieTags !== undefined) {
            updates.movieTags = movieTags;
        }

        await updateDoc(ref, updates);
        const snap = await getDoc(ref);
        return { id: snap.id, ...snap.data() } as Dialog;
    }

    async toggleDialogLike(dialogId: string): Promise<{ likedBy: string[]; likes: number } | undefined> {
        return this.togglePostLike('dialog', dialogId);
    }

    private async togglePostLike(contentType: 'dialog' | 'review', postId: string): Promise<{ likedBy: string[]; likes: number } | undefined> {
        if (!this.currentUser) throw new Error("Not logged in");
        const author = this.currentUser;
        const collectionName = contentType === 'dialog' ? 'dialogs' : 'reviews';
        const notificationRef = doc(collection(db, 'notifications'));
        let ref = doc(db, collectionName, postId);
        let baseline: string | undefined;
        let intendedLike: boolean | undefined;
        return commitActivity(() => runTransaction(db, async transaction => {
            ref = doc(db, collectionName, postId);
            let snap = await transaction.get(ref);
            if (!snap.exists()) throw new Error('This post is no longer available');
            let data = snap.data();
            if (data.isRetweet && data.originalId) {
                ref = doc(db, collectionName, data.originalId);
                snap = await transaction.get(ref);
                if (!snap.exists()) throw new Error('This post is no longer available');
                data = snap.data();
            }
            const likedBy = [...new Set<string>(data.likedBy || [])];
            baseline = JSON.stringify([...(data.likedBy || [])].sort());
            const alreadyLiked = likedBy.includes(author.id);
            intendedLike ??= !alreadyLiked;
            const remaining = intendedLike ? [...likedBy.filter(id => id !== author.id), author.id] : likedBy.filter(id => id !== author.id);
            if (alreadyLiked === intendedLike) return { likedBy: remaining, likes: remaining.length };
            let recipientId = data.userId;
            if (!alreadyLiked && !recipientId) {
                const username = contentType === 'dialog' ? data.username : data.userUsername;
                if (username) {
                    const users = await getDocs(query(collection(db, 'users'), where('username', '==', username)));
                    recipientId = users.docs[0]?.id;
                }
            }
            if (!alreadyLiked && recipientId && recipientId !== author.id) {
                const recipient = await transaction.get(doc(db, 'users', recipientId));
                if (!recipient.exists() || recipient.data().accountDeletionPending) recipientId = undefined;
            }
            transaction.update(ref, { likedBy: remaining, likes: remaining.length });
            if (!alreadyLiked && recipientId && recipientId !== author.id) {
                // A stable reference survives transaction retries. The like and alert
                // become visible in the same commit, including for legacy owners.
                transaction.set(notificationRef, {
                    recipientId, senderId: author.id, senderName: author.displayName || author.username || 'Film fan',
                    ...(author.username ? { senderUsername: author.username } : {}),
                    ...(author.profileImageUrl ? { senderAvatar: author.profileImageUrl } : {}),
                    type: 'like', postId: snap.id, contentType,
                    postText: contentType === 'dialog' ? (data.text || '').substring(0, 50)
                        : `liked your review of ${data.movieTitle}`,
                    createdAt: new Date().toISOString(), read: false,
                });
            }
            return { likedBy: remaining, likes: remaining.length };
        }), () => this.hasConcurrentReaction(ref, baseline));
    }

    private async hasConcurrentReaction(ref: DocumentReference, baseline: string | undefined): Promise<boolean> {
        if (baseline === undefined) return false;
        try {
            const fresh = await getDocFromServer(ref);
            return fresh.exists() && JSON.stringify([...(fresh.data().likedBy || [])].sort()) !== baseline;
        } catch { return false; }
    }

    async toggleDialogRepost(dialogId: string, shouldRepost?: boolean): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");
        const currentUser = this.currentUser;
        const userId = currentUser.id;

        const selectedSnap = await getDoc(doc(db, "dialogs", dialogId));
        if (!selectedSnap.exists()) throw new Error("Dialog not found");
        const selectedData = selectedSnap.data() as Dialog;
        const originalId = selectedData.isRetweet && selectedData.originalId ? selectedData.originalId : dialogId;
        const originalRef = doc(db, "dialogs", originalId);
        const repostRef = doc(db, "dialogs", `${originalId}_${userId}`);

        // Older reposts used random ids. Include them in the same atomic removal so
        // one undo cannot leave duplicate feed cards behind.
        const legacySnapshot = await getDocs(query(collection(db, "dialogs"), where("originalId", "==", originalId)));
        const legacyRefs = legacySnapshot.docs
            .filter(candidate => candidate.id !== repostRef.id)
            .filter(candidate => {
                const value = candidate.data() as Dialog;
                return value.retweetedByUserId === userId ||
                    (!value.retweetedByUserId && value.retweetedByUsername === currentUser.username);
            })
            .map(candidate => candidate.ref);

        const result = await runTransaction(db, async (transaction) => {
            const originalSnap = await transaction.get(originalRef);
            const repostSnap = await transaction.get(repostRef);
            if (!originalSnap.exists()) throw new Error("Original dialog not found");

            const data = originalSnap.data() as Dialog;
            const repostedBy = [...new Set(data.repostedBy || [])];
            const currentlyReposted = repostedBy.includes(userId) || repostSnap.exists() || legacyRefs.length > 0;
            const nextReposted = shouldRepost ?? !currentlyReposted;
            const newRepostedBy = nextReposted
                ? [...repostedBy.filter(id => id !== userId), userId]
                : repostedBy.filter(id => id !== userId);

            transaction.update(originalRef, {
                repostedBy: newRepostedBy,
                reposts: newRepostedBy.length,
            });

            const changedAt = new Date().toISOString();
            let repost: Dialog | null = null;
            if (nextReposted) {
                const repostData: Omit<Dialog, 'id'> = {
                    ...data,
                    // The wrapper belongs to the reposter for Firestore ownership and
                    // profile queries; author identity stays in the original fields.
                    userId,
                    ...(data.userId ? { originalAuthorId: data.userId } : {}),
                    isRetweet: true,
                    retweetedBy: currentUser.displayName,
                    retweetedByUsername: currentUser.username,
                    retweetedByUserId: userId,
                    originalId,
                    createdAt: changedAt,
                    tmdbRefreshedAt: data.tmdbRefreshedAt || data.createdAt,
                    reposts: newRepostedBy.length,
                    repostedBy: newRepostedBy,
                };
                transaction.set(repostRef, repostData);
                repost = { ...repostData, id: repostRef.id };
                legacyRefs.forEach(ref => transaction.delete(ref));
            } else {
                transaction.delete(repostRef);
                legacyRefs.forEach(ref => transaction.delete(ref));
            }

            return { data, didAdd: nextReposted && !currentlyReposted, nextReposted, changedAt, repost, newRepostedBy };
        });

        publishRepostActivity({ collection: 'dialogs', userId, username: currentUser.username, originalId,
            enabled: result.nextReposted, changedAt: result.changedAt, repostedBy: result.newRepostedBy, repost: result.repost });

        if (!result.didAdd) return;
        const data = result.data;
        let recipientId = data.userId || "";

        if (!recipientId && data.username) {
            const user = await this.getUserByUsername(data.username);
            if (user) recipientId = user.id;
        }

        if (recipientId && recipientId !== userId) {
            try {
                const notification: Omit<Notification, "id"> = {
                    recipientId,
                    senderId: userId,
                    senderName: currentUser.displayName,
                    senderUsername: currentUser.username,
                    senderAvatar: currentUser.profileImageUrl,
                    type: 'repost',
                    postId: originalId,
                    contentType: 'dialog',
                    postText: data.text.substring(0, 50),
                    createdAt: new Date().toISOString(),
                    read: false
                };
                await addDoc(collection(db, "notifications"), notification);
            } catch (error) {
                // The repost itself has committed; notification delivery must not
                // roll a successful interaction back in the UI.
                console.error('[mockDb] Failed to create dialog repost notification:', error);
            }
        }
    }

    // --- Report Methods ---

    async createReport(reason: string, tweetId: string, reportedUser: string): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");

        const reportData: Omit<Report, 'id'> = {
            reason,
            tweetId,
            reportedBy: this.currentUser.id,
            reportedUser,
            status: 'Pending',
            timestamp: new Date().toISOString()
        };

        await addDoc(collection(db, "reports"), reportData);
        console.log('[mockDb] Report created:', reportData);
    }

    async getPendingReports(): Promise<any[]> {
        if (!this.currentUser?.isAdmin) throw new Error("Unauthorized");

        const q = query(collection(db, "reports"), where("status", "==", "Pending"));
        const snapshot = await getDocs(q);

        const reports = await Promise.all(snapshot.docs.map(async (docSnap) => {
            const report = { id: docSnap.id, ...docSnap.data() } as Report;

            // Fetch reporter email
            const reporterRef = doc(db, "users", report.reportedBy);
            const reporterSnap = await getDoc(reporterRef);
            const reporterEmail = reporterSnap.exists() ? reporterSnap.data().email : "Unknown";

            // Fetch content
            let contentText = "Content not found";
            let contentId = report.tweetId;

            // Try dialogs first
            let contentRef = doc(db, "dialogs", contentId);
            let contentSnap = await getDoc(contentRef);

            if (contentSnap.exists()) {
                contentText = contentSnap.data().text;
            } else {
                // Try reviews
                contentRef = doc(db, "reviews", contentId);
                contentSnap = await getDoc(contentRef);
                if (contentSnap.exists()) {
                    contentText = contentSnap.data().text;
                }
            }

            return {
                ...report,
                reporterEmail,
                content: contentText,
                contentType: contentSnap.exists() ? (contentSnap.ref.path.includes('dialogs') ? 'dialog' : 'review') : 'unknown'
            };
        }));

        return reports;
    }

    async resolveReport(reportId: string, action: 'keep' | 'delete_tweet' | 'ban_user'): Promise<void> {
        if (!this.currentUser?.isAdmin) throw new Error("Unauthorized");

        const reportRef = doc(db, "reports", reportId);
        const reportSnap = await getDoc(reportRef);

        if (!reportSnap.exists()) throw new Error("Report not found");
        const report = reportSnap.data() as Report;

        // Update report status
        await updateDoc(reportRef, { status: 'Resolved' });

        if (action === 'keep') return;

        if (action === 'delete_tweet' || action === 'ban_user') {
            // Delete content
            try {
                // Try deleting as dialog
                await deleteDoc(doc(db, "dialogs", report.tweetId));
            } catch (e) {
                // If failed, might be review or already deleted
                try {
                    await deleteDoc(doc(db, "reviews", report.tweetId));
                } catch (e2) {
                    console.log("Content already deleted or not found");
                }
            }
        }

        if (action === 'ban_user') {
            await this.suspendUser(report.reportedUser);
        }
    }


    // --- Comment Methods ---

    subscribeToComments(postId: string, callback: (comments: Comment[]) => void, onError: (error: Error) => void): Unsubscribe {
        // One equality filter works for old and new threads without a new composite index.
        const source = query(collection(db, 'comments'), where('dialogId', '==', postId));
        return onSnapshot(source, snapshot => {
            callback(snapshot.docs.map(item => ({ ...item.data(), id: item.id } as Comment)));
        }, onError);
    }

    subscribeToConversationPost(type: 'dialog' | 'review', postId: string,
        callback: (post: Dialog | Review | null) => void, onError: (error: Error) => void): Unsubscribe {
        return onSnapshot(doc(db, type === 'dialog' ? 'dialogs' : 'reviews', postId), snapshot => {
            callback(snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } as Dialog | Review : null);
        }, onError);
    }

    async getComments(dialogId: string): Promise<Comment[]> {
        const q = query(
            collection(db, "comments"),
            where("dialogId", "==", dialogId)
        );
        const querySnapshot = await getDocs(q);
        const comments = querySnapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as Comment));
        if (this.currentUser) void (async () => {
            // Repair old deletion counters without delaying the visible thread.
            const dialogRef = doc(db, 'dialogs', dialogId);
            const dialog = await getDoc(dialogRef);
            const postRef = dialog.exists() ? dialogRef : doc(db, 'reviews', dialogId);
            const before = dialog.exists() ? dialog : await getDoc(postRef);
            if (!before.exists() || before.data().comments === comments.length) return;
            // Read after the baseline. Atomic creates/deletes racing this repair
            // change the count and prevent an older read overwriting them.
            const currentReplies = await getDocs(q);
            await runTransaction(db, async transaction => {
                const current = await transaction.get(postRef);
                if (current.exists() && current.data().comments === before.data().comments) {
                    transaction.update(postRef, { comments: currentReplies.docs.length });
                }
            });
        })().catch(error => console.error('Failed to reconcile reply count', error));
        return comments;
    }

    async addComment(dialogId: string, text: string, parentId?: string): Promise<Comment> {
        if (!this.currentUser) throw new Error("Not logged in");

        const author = this.currentUser;
        let parent: Comment | undefined;
        let postData: Record<string, any> = {};
        let contentType: 'dialog' | 'review' = 'review';

        const commentData = {
            dialogId,
            parentId: parentId || null,
            userId: author.id,
            user: author.displayName,
            username: author.username,
            userAvatar: author.profileImageUrl,
            text,
            createdAt: new Date().toISOString(),
            likes: 0,
            likedBy: []
        };

        const docRef = doc(collection(db, 'comments'));
        // The reply and its parent count commit together. Account deletion can
        // never remove a reply whose background increment arrives afterward.
        await runTransaction(db, async transaction => {
            const dialog = await transaction.get(doc(db, 'dialogs', dialogId));
            const post = dialog.exists() ? dialog : await transaction.get(doc(db, 'reviews', dialogId));
            if (!post.exists()) throw new Error('This post is no longer available');
            postData = post.data();
            contentType = dialog.exists() ? 'dialog' : 'review';
            if (parentId) {
                const parentSnap = await transaction.get(doc(db, 'comments', parentId));
                if (!parentSnap.exists() || parentSnap.data().dialogId !== dialogId) {
                    throw new Error('The comment you are replying to is no longer available');
                }
                parent = { ...parentSnap.data(), id: parentSnap.id } as Comment;
            }
            transaction.set(docRef, commentData);
            transaction.update(post.ref, { comments: increment(1) });
        });

        // Notification delivery should not keep the composer spinning or turn a successful post
        // into a visible failure (and a duplicate-producing retry).
        void this.syncCommentSideEffects(dialogId, text, author, docRef.id, postData, contentType, parent).catch((error) => {
            console.error("Failed to sync comment metadata", error);
        });

        return { id: docRef.id, ...commentData } as Comment;
    }

    private async syncCommentSideEffects(
        postId: string, text: string, author: User, commentId: string,
        post: Record<string, any>, contentType: 'dialog' | 'review', parent?: Comment,
    ): Promise<void> {
        // Reuse the post and parent already validated by the successful transaction;
        // no extra post reads stand between a committed reply and its alerts.
        const resolveUserId = async (userId?: string, username?: string): Promise<string> => {
            if (userId) return userId;
            if (!username) return '';
            const users = await getDocs(query(collection(db, "users"), where("username", "==", username)));
            return users.empty ? '' : users.docs[0].id;
        };
        const operations: Array<() => Promise<unknown>> = [];
        const recipients = new Map<string, boolean>();
        const owners = await Promise.allSettled([
            resolveUserId(post.userId, contentType === 'dialog' ? post.username : post.userUsername),
            parent ? resolveUserId(parent.userId, parent.username) : Promise.resolve(''),
        ]);
        owners.forEach((result, index) => {
            if (result.status === 'fulfilled' && result.value && result.value !== author.id) {
                recipients.set(result.value, index === 1 || recipients.get(result.value) === true);
            } else if (result.status === 'rejected') {
                console.error("Failed to resolve comment notification recipient", result.reason);
            }
        });
        for (const [recipientId, isParentAuthor] of recipients) {
            const notification: Omit<Notification, "id"> = {
                recipientId, senderId: author.id, senderName: author.displayName || author.username || 'Film fan',
                ...(author.username ? { senderUsername: author.username } : {}),
                ...(author.profileImageUrl ? { senderAvatar: author.profileImageUrl } : {}),
                type: 'comment', postId, contentType, commentId,
                ...(isParentAuthor && parent ? { parentCommentId: parent.id } : {}),
                postText: text.substring(0, 50), createdAt: new Date().toISOString(), read: false,
            };
            operations.push(() => deliverActivity(
                () => setDoc(doc(db, "notifications", `comment_${commentId}_${recipientId}`), notification),
                () => this.currentUser?.id === author.id,
            ));
        }
        const results = await Promise.allSettled(operations.map(operation => operation()));
        results.forEach(result => {
            if (result.status === 'rejected') console.error("Failed to sync comment metadata", result.reason);
        });
    }

    async updateComment(id: string, text: string): Promise<void> {
        const ref = doc(db, "comments", id);
        await updateDoc(ref, { text });
    }

    async deleteComment(commentId: string, dialogId: string): Promise<void> {
        if (!this.currentUser) throw new Error('Not logged in');
        await deleteCommentWithCount(db, commentId, { doc, runTransaction }, this.currentUser.id);
    }

    async toggleCommentLike(commentId: string, desiredLiked?: boolean): Promise<Pick<Comment, 'likedBy' | 'likes'>> {
        if (!this.currentUser) throw new Error("Not logged in");
        const author = this.currentUser;
        const userId = author.id;
        const ref = doc(db, "comments", commentId);
        // Allocate once: transaction retries must use the same notification document.
        const notificationRef = doc(collection(db, "notifications"));
        let baseline: string | undefined;
        let intendedLike = desiredLiked;
        return commitActivity(() => runTransaction(db, async transaction => {
            const snap = await transaction.get(ref);
            if (!snap.exists()) throw new Error("Comment not found");
            const comment = snap.data();
            const likedBy = [...new Set<string>(comment.likedBy || [])];
            baseline = JSON.stringify([...(comment.likedBy || [])].sort());
            const wasLiked = likedBy.includes(userId);
            intendedLike ??= !wasLiked;
            const shouldLike = intendedLike;
            const nextLikedBy = shouldLike ? [...likedBy.filter(id => id !== userId), userId]
                : likedBy.filter(id => id !== userId);
            const result = { likedBy: nextLikedBy, likes: nextLikedBy.length };
            if (wasLiked === shouldLike) return result;

            let notification: Omit<Notification, 'id'> | undefined;
            if (shouldLike) {
                let recipientId = comment.userId;
                if (!recipientId && comment.username) {
                    const users = await getDocs(query(collection(db, "users"), where("username", "==", comment.username)));
                    recipientId = users.docs[0]?.id;
                }
                if (recipientId && recipientId !== userId && comment.dialogId) {
                    const dialog = await transaction.get(doc(db, "dialogs", comment.dialogId));
                    const contentType = dialog.exists() ? 'dialog' : 'review';
                    const post = dialog.exists() ? dialog : await transaction.get(doc(db, "reviews", comment.dialogId));
                    if (post.exists()) {
                        notification = {
                            recipientId, senderId: userId, senderName: author.displayName,
                            ...(author.username ? { senderUsername: author.username } : {}),
                            ...(author.profileImageUrl ? { senderAvatar: author.profileImageUrl } : {}),
                            type: 'like', postId: comment.dialogId, contentType, commentId,
                            ...(comment.parentId ? { parentCommentId: comment.parentId } : {}),
                            postText: typeof comment.text === 'string' ? comment.text.substring(0, 50) : '',
                            createdAt: new Date().toISOString(), read: false,
                        };
                    }
                }
            }
            // All reads precede writes. The alert and like commit together, so a
            // closed/suspended sender app cannot leave a saved like without its alert.
            transaction.update(ref, result);
            if (notification) transaction.set(notificationRef, notification);
            return result;
        }), () => this.hasConcurrentReaction(ref, baseline));
    }


    // --- Movie Methods ---

    async getUserMovies(status: 'watched' | 'watchlist'): Promise<UserMovie[]> {
        if (!this.currentUser) return [];
        const movies = await getLibraryMovies(this.currentUser.id, status);

        // If fetching watched movies, also include reviewed movies
        if (status === 'watched') {
            const reviewsQ = query(collection(db, "reviews"), where("userId", "==", this.currentUser.id));
            const reviewsSnap = await getDocs(reviewsQ);
            reviewsSnap.docs.forEach(doc => {
                const review = doc.data();
                if (review.isRetweet) return;
                // Create synthetic UserMovie from review data
                movies.push({
                    id: `review_${doc.id}`,
                    userId: this.currentUser!.id,
                    movieId: review.movieId,
                    status: 'watched',
                    dateAdded: review.createdAt,
                    rating: review.rating,
                    movie: {
                        id: review.movieId,
                        title: review.movieTitle,
                        poster: review.moviePoster,
                        year: review.movieYear,
                        media_type: review.mediaType || 'movie',
                    }
                } as UserMovie);
            });
        }

        // Deduplicate by movieId
        const uniqueMovies = new Map<string, UserMovie>();
        movies.forEach(m => {
            if (!uniqueMovies.has(m.movieId)) {
                uniqueMovies.set(m.movieId, m);
            }
        });

        return Array.from(uniqueMovies.values());
    }

    async getUserMoviesByUserId(userId: string, status: 'watched' | 'watchlist'): Promise<UserMovie[]> {
        const movies = await getLibraryMovies(userId, status);

        // If fetching watched movies, also include reviewed movies
        if (status === 'watched') {
            const reviewsQ = query(collection(db, "reviews"), where("userId", "==", userId));
            const reviewsSnap = await getDocs(reviewsQ);
            reviewsSnap.docs.forEach(doc => {
                const review = doc.data();
                if (review.isRetweet) return;
                // Create synthetic UserMovie from review data
                movies.push({
                    id: `review_${doc.id}`,
                    userId: userId,
                    movieId: review.movieId,
                    status: 'watched',
                    dateAdded: review.createdAt,
                    rating: review.rating,
                    movie: {
                        id: review.movieId,
                        title: review.movieTitle,
                        poster: review.moviePoster,
                        year: review.movieYear,
                        media_type: review.mediaType || 'movie',
                    }
                } as UserMovie);
            });
        }

        // Deduplicate by movieId
        const uniqueMovies = new Map<string, UserMovie>();
        movies.forEach(m => {
            if (!uniqueMovies.has(m.movieId)) {
                uniqueMovies.set(m.movieId, m);
            }
        });

        return Array.from(uniqueMovies.values());
    }

    async setUserMovieStatus(movie: Movie, status: LibraryStatus): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");
        const userId = this.currentUser.id;
        await setLibraryStatus(userId, movie, status);
        // Prediction work must not keep a successful library save pending.
        if (status === 'watched' && this.currentUser?.id === userId) {
            void this.autoRevealPredictionsForMovie(String(movie.id));
        }
    }

    async getUserMovieStatus(movieId: string): Promise<LibraryStatus> {
        if (!this.currentUser) return null;
        return getLibraryStatus(this.currentUser.id, String(movieId));
    }

    subscribeToUserMovies(
        userId: string, status: 'watched' | 'watchlist', callback: (movies: UserMovie[], loaded?: boolean) => void,
        onError?: (error: Error) => void,
    ): () => void {
        let library: UserMovie[] = [];
        let reviewed: UserMovie[] = [];
        let libraryLoaded = false;
        let reviewsLoaded = status !== 'watched';
        const emit = () => {
            const unique = new Map<string, UserMovie>();
            [...library, ...reviewed].forEach(movie => {
                if (!unique.has(String(movie.movieId))) unique.set(String(movie.movieId), movie);
            });
            callback(Array.from(unique.values()), libraryLoaded && reviewsLoaded);
        };
        const stopLibrary = subscribeToLibraryMovies(userId, status, (movies, loaded) => { library = movies; libraryLoaded = loaded; emit(); }, onError);
        const stopReviews = status === 'watched'
            ? onSnapshot(query(collection(db, 'reviews'), where('userId', '==', userId)), snapshot => {
                reviewsLoaded = true;
                reviewed = snapshot.docs.filter(item => !item.data().isRetweet).map(item => {
                    const review = item.data();
                    return {
                        id: `review_${item.id}`, userId, movieId: String(review.movieId), status: 'watched',
                        dateAdded: review.createdAt, rating: review.rating,
                        movie: { id: String(review.movieId), title: review.movieTitle, poster: review.moviePoster,
                            year: review.movieYear, media_type: review.mediaType || 'movie' },
                    } as UserMovie;
                });
                emit();
            }, onError)
            : () => {};
        return () => { stopLibrary(); stopReviews(); };
    }

    async getMovieInterestState(movieId: string): Promise<{ interested: boolean; count: number }> {
        const normalizedMovieId = String(movieId);
        const [counts, interestSnap] = await Promise.all([
            this.getMovieInterestCounts([normalizedMovieId]),
            this.currentUser
                ? getDoc(doc(db, "user_movies", `${this.currentUser.id}_${normalizedMovieId}_interest`))
                : Promise.resolve(null),
        ]);

        return {
            interested: Boolean(interestSnap?.exists() && interestSnap.data().status === 'interested'),
            count: counts[normalizedMovieId] || 0,
        };
    }

    async setMovieInterest(movie: Movie, interested: boolean): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");

        const movieId = String(movie.id);
        const interestRef = doc(db, "user_movies", `${this.currentUser.id}_${movieId}_interest`);
        // Queue the requested state directly. Firestore applies writes locally
        // before server acknowledgement and preserves their order, including offline.
        if (!interested) {
            await deleteDoc(interestRef);
            return;
        }

        await setDoc(interestRef, {
            userId: this.currentUser.id,
            movieId,
            status: 'interested',
            dateAdded: new Date().toISOString(),
            movie: {
                id: movieId,
                title: movie.title,
                year: movie.year || "",
                poster: movie.poster || "",
                backdrop: movie.backdrop || "",
                media_type: 'movie',
                release_date: movie.release_date || "",
                releasePending: movie.releasePending === true,
            },
        });
    }

    async getMovieInterestCounts(movieIds: Array<string | number>): Promise<Record<string, number>> {
        const ids = Array.from(new Set(movieIds.map(String).filter(Boolean)));
        if (ids.length === 0) return {};

        const [snapshots, predictionCounts] = await Promise.all([Promise.all(Array.from({ length: Math.ceil(ids.length / 30) }, (_, index) => {
            const chunk = ids.slice(index * 30, index * 30 + 30);
            return getDocs(query(collection(db, "user_movies"), where("movieId", "in", chunk)));
        })), predictionInterestCounts(ids)]);
        const interestedUsers = new Set<string>();
        const counts: Record<string, number> = {};

        snapshots.forEach(snapshot => snapshot.docs.forEach(interestDoc => {
            const data = interestDoc.data();
            if (data.status !== 'interested') return;
            const movieId = String(data.movieId || '');
            const userId = String(data.userId || interestDoc.id);
            if (!movieId || interestedUsers.has(`${movieId}:${userId}`)) return;
            interestedUsers.add(`${movieId}:${userId}`);
            counts[movieId] = (counts[movieId] || 0) + 1;
        }));

        for (const [id, count] of Object.entries(predictionCounts)) counts[id] = (counts[id] || 0) + count;
        return counts;
    }

    async getUserMovieInterests(userId: string): Promise<MovieInterest[]> {
        const snapshot = await getDocs(query(collection(db, "user_movies"), where("userId", "==", userId)));
        return snapshot.docs
            .filter(interestDoc => {
                const data = interestDoc.data();
                return data.status === 'interested' && isUpcomingInterest(data.movie);
            })
            .map(interestDoc => ({ id: interestDoc.id, ...interestDoc.data() } as MovieInterest))
            .sort((a, b) => (a.movie.release_date || '9999-12-31').localeCompare(b.movie.release_date || '9999-12-31'));
    }

    subscribeToUserMovieInterests(
        userId: string,
        callback: (interests: MovieInterest[]) => void,
        onError?: (error: Error) => void,
    ): Unsubscribe {
        return onSnapshot(query(collection(db, "user_movies"), where("userId", "==", userId)), snapshot => {
            callback(snapshot.docs
                .filter(interestDoc => {
                    const data = interestDoc.data();
                    return data.status === 'interested' && isUpcomingInterest(data.movie);
                })
                .map(interestDoc => ({ id: interestDoc.id, ...interestDoc.data() } as MovieInterest))
                .sort((a, b) => (a.movie.release_date || '9999-12-31').localeCompare(b.movie.release_date || '9999-12-31')));
        }, onError);
    }

    // --- Follow System Methods ---

    async followUser(targetUserId: string): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");
        if (this.currentUser.id === targetUserId) throw new Error("Cannot follow yourself");

        const followerId = this.currentUser.id;
        const followId = `${followerId}_${targetUserId}`;

        const followData: Follow = {
            id: followId,
            followerId,
            followingId: targetUserId,
            createdAt: new Date().toISOString()
        };

        await setDoc(doc(db, "follows", followId), followData);

        // Create notification for the target user
        if (targetUserId !== followerId) {
            try {
                const notification: Omit<Notification, "id"> = {
                    recipientId: targetUserId,
                    senderId: followerId,
                    senderName: this.currentUser.displayName,
                    senderUsername: this.currentUser.username,
                    senderAvatar: this.currentUser.profileImageUrl,
                    type: 'follow',
                    postId: "", // No post ID for follow
                    postText: "started following you",
                    createdAt: new Date().toISOString(),
                    read: false
                };
                await addDoc(collection(db, "notifications"), notification);
            } catch (e) {
                console.error("Failed to send follow notification", e);
            }
        }
    }

    async unfollowUser(targetUserId: string): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");
        const followerId = this.currentUser.id;
        const followId = `${followerId}_${targetUserId}`;
        await deleteDoc(doc(db, "follows", followId));
    }

    async isFollowing(targetUserId: string): Promise<boolean> {
        if (!this.currentUser) return false;
        const followerId = this.currentUser.id;
        const followId = `${followerId}_${targetUserId}`;
        const docSnap = await getDoc(doc(db, "follows", followId));
        return docSnap.exists();
    }

    async getFollowers(userId: string): Promise<User[]> {
        const q = query(collection(db, "follows"), where("followingId", "==", userId));
        const snapshot = await getDocs(q);
        const followerIds = snapshot.docs.map(d => d.data().followerId);

        if (followerIds.length === 0) return [];

        const users: User[] = [];
        for (const id of followerIds) {
            const userDoc = await getDoc(doc(db, "users", id));
            if (userDoc.exists()) {
                users.push({ id: userDoc.id, ...userDoc.data() } as User);
            }
        }
        return users;
    }

    async getFollowing(userId: string): Promise<User[]> {
        const q = query(collection(db, "follows"), where("followerId", "==", userId));
        const snapshot = await getDocs(q);
        const followingIds = snapshot.docs.map(d => d.data().followingId);

        if (followingIds.length === 0) return [];

        const users: User[] = [];
        for (const id of followingIds) {
            const userDoc = await getDoc(doc(db, "users", id));
            if (userDoc.exists()) {
                users.push({ id: userDoc.id, ...userDoc.data() } as User);
            }
        }
        return users;
    }

    subscribeToFollowers(
        userId: string,
        callback: (
            followersCount: number | null,
            followers: User[],
            followerProfilesHydrated: boolean,
        ) => void,
        onError?: (error: Error) => void,
    ): Unsubscribe {
        const q = query(collection(db, "follows"), where("followingId", "==", userId));
        const storage = getProfileStatsStorage();
        let lastKnownCount = readProfileStatsCache(storage, userId).followersCount;
        let active = true;
        let hydrationSequence = 0;

        const unsubscribe = onSnapshot(q, { includeMetadataChanges: true }, async (snapshot) => {
            const snapshotSequence = ++hydrationSequence;
            const followerIds = snapshot.docs.map(d => d.data().followerId);
            const snapshotCount = snapshot.size;
            const isPartialSnapshot = snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites;
            const followersCount = isPartialSnapshot
                ? snapshotCount > 0 || lastKnownCount !== null
                    ? Math.max(snapshotCount, lastKnownCount ?? 0)
                    : null
                : snapshotCount;

            if (followersCount !== null) {
                lastKnownCount = followersCount;
                if (!isPartialSnapshot) {
                    writeProfileStatsCache(storage, userId, { followersCount });
                }
            }

            await publishFollowerSnapshot(
                followerIds,
                followersCount,
                async (id) => {
                    const userDocument = await getDoc(doc(db, "users", id));
                    return userDocument.exists()
                        ? { id: userDocument.id, ...userDocument.data() } as User
                        : null;
                },
                callback,
                () => active && snapshotSequence === hydrationSequence,
            );
        }, (error) => {
            if (!active) return;
            console.warn('Follower subscription is unavailable:', error);
            onError?.(error);
        });

        return () => {
            active = false;
            hydrationSequence += 1;
            unsubscribe();
        };
    }

    // --- Review Methods ---

    async addReview(reviewData: Omit<Review, 'id' | 'createdAt' | 'likes' | 'likedBy' | 'comments' | 'reposts' | 'repostedBy'>, options: ReviewSaveOptions = {}): Promise<Review> {
        if (!this.currentUser) throw new Error("Not logged in");
        if (!isValidReviewRating(reviewData.rating, reviewData.ratingMode)) throw new Error('Choose a valid review rating');

        // The active session already contains the author data we need. Reading
        // the user document here made every post wait on an unrelated network
        // request before the actual review write could begin.
        const currentBadge = this.currentUser.verificationBadge || null;

        const newReview: Omit<Review, 'id'> = {
            ...reviewData,
            ratingMode: reviewData.ratingMode || 'reaction',
            userId: this.currentUser.id,
            userDisplayName: this.currentUser.displayName,
            userUsername: this.currentUser.username,
            userAvatar: this.currentUser.profileImageUrl,
            userVerificationBadge: currentBadge,
            createdAt: new Date().toISOString(),
            likes: 0,
            likedBy: [],
            comments: 0,
            reposts: 0,
            repostedBy: [],
            isSpoiler: reviewData.isSpoiler || false,
            tmdbRefreshedAt: new Date().toISOString()
        };

        // Allocate the ID locally so the UI can leave the composer while the
        // SDK synchronizes. The returned promise still means server-confirmed.
        const docRef = doc(collection(db, "reviews"));
        const postedReview = { id: docRef.id, ...newReview };
        const committed = setDoc(docRef, newReview);
        options.onQueued?.(postedReview);
        await committed;

        // The review is already durable at this point. Mention notifications
        // can involve several lookups and writes, so keep them off the submit
        // path rather than holding the review composer open.
        if (this.currentUser?.id === newReview.userId) void this.createMentionNotifications(reviewData.text, docRef.id, 'review', reviewData.text)
            .catch((error) => {
                console.error("Review posted, but mention notifications could not be created:", error);
            });

        void import('./utils/predictAnalytics').then(({predictFollowup})=>predictFollowup('review',newReview.userId,docRef.id)).catch(()=>{});
        if (this.currentUser?.id === newReview.userId) window.dispatchEvent(new CustomEvent('filmee:review-posted', { detail: postedReview }));
        return postedReview;
    }

    async getReview(id: string): Promise<Review | null> {
        // Missing content and a failed connection are different outcomes. A failed
        // quiet revalidation must preserve the review already visible to the reader.
        const docSnap = await getDoc(doc(db, "reviews", id));
        return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } as Review : null;
    }

    subscribeToReviews(callback: (reviews: Review[], window?: LiveFeedWindow) => void, onError?: (error: Error) => void): Unsubscribe {
        const q = query(
            collection(db, "reviews"),
            orderBy("createdAt", "desc"),
            orderBy(documentId(), "desc"),
            firestoreLimit(HOME_REALTIME_LIMIT),
        );
        return subscribeToHydratedFeed('reviews', q, callback, onError);
    }

    /**
     * Fetch the next bounded page for both home-feed sources. Cursors are kept
     * independent because one collection can run out before the other.
     */
    async getOlderFeedPage(
        dialogCursor: FeedPageCursor | null,
        reviewCursor: FeedPageCursor | null,
        pageSize = HOME_PAGE_SIZE,
    ): Promise<PaginatedFeedResult> {
        const safePageSize = Math.max(1, Math.min(pageSize, HOME_PAGE_SIZE));

        const fetchPage = async <T extends Dialog | Review>(
            collectionName: 'dialogs' | 'reviews',
            cursor: FeedPageCursor | null,
        ): Promise<{ posts: T[]; cursor: FeedPageCursor | null; hasMore: boolean }> => {
            if (!cursor) return { posts: [], cursor: null, hasMore: false };
            const pageQuery = query(
                collection(db, collectionName),
                orderBy("createdAt", "desc"),
                orderBy(documentId(), "desc"),
                startAfter(cursor.createdAt, cursor.id),
                firestoreLimit(safePageSize),
            );
            const snapshot = await getDocs(pageQuery);
            const rawPosts = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as T));
            return {
                posts: await hydrateMissingRepostCopies(collectionName, rawPosts),
                cursor: cursorFromPost(rawPosts.at(-1)),
                hasMore: rawPosts.length === safePageSize,
            };
        };

        const [dialogPage, reviewPage] = await Promise.all([
            fetchPage<Dialog>('dialogs', dialogCursor),
            fetchPage<Review>('reviews', reviewCursor),
        ]);
        return {
            dialogs: dialogPage.posts,
            reviews: reviewPage.posts,
            dialogCursor: dialogPage.cursor,
            reviewCursor: reviewPage.cursor,
            hasMoreDialogs: dialogPage.hasMore,
            hasMoreReviews: reviewPage.hasMore,
            hasMore: dialogPage.hasMore || reviewPage.hasMore,
        };
    }

    async getUserReviews(userId: string): Promise<Review[]> {
        const q = query(
            collection(db, "reviews"),
            where("userId", "==", userId),
        );
        const snapshot = await getDocs(q);
        const rawReviews = snapshot.docs
            .map(doc => ({ id: doc.id, ...doc.data() } as Review))
            .filter(review => belongsToProfileActivity(review, 'reviews', userId));
        const reviews = await hydrateMissingRepostCopies('reviews', rawReviews);
        return mergeUniquePosts(reviews);
    }

    async getUserReviewForMovie(userId: string, movieId: string, mediaType?: 'movie' | 'tv'): Promise<Review | null> {
        const q = query(
            collection(db, "reviews"),
            where("userId", "==", userId),
            where("movieId", "==", movieId)
        );
        const snapshot = await getDocs(q);
        const originalReview = snapshot.docs.find((review) => {
            const data = review.data() as Review;
            if (data.isRetweet) return false;
            if (!mediaType) return true;
            return (data.mediaType || 'movie') === mediaType;
        });
        if (!originalReview) return null;
        return { id: originalReview.id, ...originalReview.data() } as Review;
    }


    subscribeToUserReviews(
        userId: string,
        callback: (reviews: Review[]) => void,
        onError?: (error: Error) => void,
        username?: string,
    ): Unsubscribe {
        return subscribeToProfileActivity('reviews', userId, username, callback, onError);
    }

    async getMovieReviews(movieId: string): Promise<Review[]> {
        const q = query(
            collection(db, "reviews"),
            where("movieId", "==", movieId)
        );
        const snapshot = await getDocs(q);
        const reviews = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Review));
        // Sort in memory to avoid Firestore composite index requirement
        return reviews.sort((a, b) => {
            if (a.createdAt > b.createdAt) return -1;
            if (a.createdAt < b.createdAt) return 1;
            return 0;
        });
    }

    async toggleReviewLike(reviewId: string): Promise<{ likedBy: string[]; likes: number } | undefined> {
        return this.togglePostLike('review', reviewId);
    }

    async toggleReviewRepost(reviewId: string, shouldRepost?: boolean): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");
        const currentUser = this.currentUser;
        const userId = currentUser.id;

        const selectedSnap = await getDoc(doc(db, "reviews", reviewId));
        if (!selectedSnap.exists()) throw new Error("Review not found");
        const selectedData = selectedSnap.data() as Review;
        const originalId = selectedData.isRetweet && selectedData.originalId ? selectedData.originalId : reviewId;
        const originalRef = doc(db, "reviews", originalId);
        const repostRef = doc(db, "reviews", `${originalId}_${userId}`);
        const legacySnapshot = await getDocs(query(collection(db, "reviews"), where("originalId", "==", originalId)));
        const legacyRefs = legacySnapshot.docs
            .filter(candidate => candidate.id !== repostRef.id)
            .filter(candidate => {
                const value = candidate.data() as Review;
                return value.retweetedByUserId === userId ||
                    (!value.retweetedByUserId && value.retweetedByUsername === currentUser.username);
            })
            .map(candidate => candidate.ref);

        const result = await runTransaction(db, async (transaction) => {
            const originalSnap = await transaction.get(originalRef);
            const repostSnap = await transaction.get(repostRef);
            if (!originalSnap.exists()) throw new Error("Original review not found");

            const data = originalSnap.data() as Review;
            const repostedBy = [...new Set(data.repostedBy || [])];
            const currentlyReposted = repostedBy.includes(userId) || repostSnap.exists() || legacyRefs.length > 0;
            const nextReposted = shouldRepost ?? !currentlyReposted;
            const newRepostedBy = nextReposted
                ? [...repostedBy.filter(id => id !== userId), userId]
                : repostedBy.filter(id => id !== userId);

            transaction.update(originalRef, {
                repostedBy: newRepostedBy,
                reposts: newRepostedBy.length,
            });

            const changedAt = new Date().toISOString();
            let repost: Review | null = null;
            if (nextReposted) {
                const repostData: Omit<Review, 'id'> = {
                    ...data,
                    userId,
                    originalAuthorId: data.userId,
                    isRetweet: true,
                    retweetedBy: currentUser.displayName,
                    retweetedByUsername: currentUser.username,
                    retweetedByUserId: userId,
                    originalId,
                    createdAt: changedAt,
                    tmdbRefreshedAt: data.tmdbRefreshedAt || data.createdAt,
                    reposts: newRepostedBy.length,
                    repostedBy: newRepostedBy,
                };
                transaction.set(repostRef, repostData);
                repost = { ...repostData, id: repostRef.id };
                legacyRefs.forEach(ref => transaction.delete(ref));
            } else {
                transaction.delete(repostRef);
                legacyRefs.forEach(ref => transaction.delete(ref));
            }

            return { data, didAdd: nextReposted && !currentlyReposted, nextReposted, changedAt, repost, newRepostedBy };
        });

        publishRepostActivity({ collection: 'reviews', userId, username: currentUser.username, originalId,
            enabled: result.nextReposted, changedAt: result.changedAt, repostedBy: result.newRepostedBy, repost: result.repost });

        if (!result.didAdd || result.data.userId === userId) return;

        try {
            const data = result.data;
            const notification: Omit<Notification, "id"> = {
                recipientId: data.userId,
                senderId: userId,
                senderName: currentUser.displayName,
                senderUsername: currentUser.username,
                senderAvatar: currentUser.profileImageUrl,
                type: 'repost',
                postId: originalId,
                contentType: 'review',
                postText: `reposted your review of ${data.movieTitle}`,
                createdAt: new Date().toISOString(),
                read: false
            };
            await addDoc(collection(db, "notifications"), notification);
        } catch (error) {
            console.error('[mockDb] Failed to create repost notification:', error);
        }
    }

    async deleteReview(reviewId: string): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");

        const reviewRef = doc(db, "reviews", reviewId);
        const reviewSnap = await getDoc(reviewRef);

        if (!reviewSnap.exists()) {
            // A retry after an acknowledged deletion is already successful.
            return;
        }

        // Check if the current user owns this review
        const reviewData = reviewSnap.data();

        // Allow if userId matches OR (userId is missing AND username matches)
        const isOwner = reviewData.userId === this.currentUser.id ||
            (!reviewData.userId && reviewData.userUsername === this.currentUser.username);

        if (!isOwner && !(canModerateContent(auth.currentUser?.uid) && this.currentUser.id === auth.currentUser?.uid)) {
            throw new Error("Not authorized to delete this review");
        }

        await this.removeModeratedReposts('reviews', reviewId);
        await deleteDoc(reviewRef);
    }

    async updateReview(reviewId: string, text: string, rating: number, movieBackdrop?: string, mediaType?: 'movie' | 'tv', isSpoiler?: boolean, ratingMode?: ReviewRatingMode, options: ReviewSaveOptions = {}): Promise<Review> {
        if (!this.currentUser) throw new Error("Not logged in");

        const editor = this.currentUser;
        const reviewRef = doc(db, "reviews", reviewId);
        // All composers already have the original review. Reuse that snapshot;
        // Firestore rules remain authoritative for ownership and permissions.
        let reviewData = options.existingReview?.id === reviewId && !options.existingReview.isRetweet
            ? options.existingReview
            : undefined;
        if (!reviewData) {
            const reviewSnap = await getDoc(reviewRef);
            if (!reviewSnap.exists()) throw new Error("Review not found");
            reviewData = { ...reviewSnap.data(), id: reviewId } as Review;
        }

        if (this.currentUser?.id !== editor.id) throw new Error('Your account changed. Please reopen the review.');
        // Preserve legacy reviews without a userId.
        const isOwner = reviewData.userId === editor.id ||
            (!reviewData.userId && reviewData.userUsername === editor.username);
        if (!isOwner) {
            throw new Error("Not authorized to update this review");
        }

        const nextRatingMode = ratingMode ?? reviewData.ratingMode ?? 'reaction';
        if (!isValidReviewRating(rating, nextRatingMode)) throw new Error('Choose a valid review rating');
        const updates: any = { text, rating, ratingMode: nextRatingMode };
        if (movieBackdrop) {
            updates.movieBackdrop = movieBackdrop;
        }
        if (mediaType) {
            updates.mediaType = mediaType;
        }
        if (isSpoiler !== undefined) {
            updates.isSpoiler = isSpoiler;
        }
        const updatedReview = { ...reviewData, ...updates, id: reviewId } as Review;
        const committed = updateDoc(reviewRef, updates);
        options.onQueued?.(updatedReview);
        await committed;
        // No read-after-write: the exact edited fields are already known.
        return updatedReview;
    }

    async getUserByUsername(username: string): Promise<User | null> {
        if (this.currentUser?.username.toLowerCase() === username.toLowerCase()) return this.currentUser;
        // 1. Try exact match (Fast)
        const q = query(collection(db, "users"), where("username", "==", username));
        const snap = await getDocs(q);
        if (!snap.empty) {
            const userData = snap.docs[0].data() as User;
            return { ...userData, id: snap.docs[0].id };
        }

        // 2. Fallback: Case-insensitive search (Slower, fetches all users)
        // This handles cases where the link might be lowercase but the DB has mixed case
        try {
            const allUsersSnap = await getDocs(collection(db, "users"));
            const match = allUsersSnap.docs.find(doc =>
                doc.data().username?.toLowerCase() === username.toLowerCase()
            );

            if (match) {
                return { id: match.id, ...match.data() } as User;
            }
        } catch (e) {
            console.error("Error in case-insensitive user search", e);
        }

        return null;
    }

    subscribeToUser(userId: string, callback: (user: User | null) => void): Unsubscribe {
        return onSnapshot(doc(db, "users", userId), snapshot => {
            callback(snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } as User : null);
        }, error => console.error("Profile subscription failed", error));
    }

    async getUser(userId: string): Promise<User | null> {
        try {
            const userDoc = await getDoc(doc(db, "users", userId));
            if (userDoc.exists()) {
                return { ...userDoc.data(), id: userDoc.id } as User;
            }
        } catch (e) {
            console.error("Error fetching user:", e);
        }
        return null;
    }

    /**
     * Search users by username or displayName (case-insensitive, partial match)
     * Used for user search in the home page search box
     */
    async searchUsers(query: string, limit: number = 5): Promise<User[]> {
        const searchTerm = query.toLowerCase().trim();
        if (searchTerm.length < 2) return [];

        try {
            const allUsersSnap = await getDocs(collection(db, "users"));
            const results: User[] = [];

            for (const userDoc of allUsersSnap.docs) {
                const user = { id: userDoc.id, ...userDoc.data() } as User;
                const usernameMatch = user.username?.toLowerCase().includes(searchTerm);
                const nameMatch = user.displayName?.toLowerCase().includes(searchTerm);

                if (usernameMatch || nameMatch) {
                    results.push(user);
                    if (results.length >= limit) break;
                }
            }

            return results;
        } catch (e) {
            console.error("Error searching users:", e);
            return [];
        }
    }

    async getUserReviewCount(username: string): Promise<number> {
        let targetUserId = "";
        if (this.currentUser && this.currentUser.username === username) {
            targetUserId = this.currentUser.id;
        } else {
            const q = query(collection(db, "users"), where("username", "==", username));
            const snap = await getDocs(q);
            if (snap.empty) return 0;
            targetUserId = snap.docs[0].id;
        }

        const reviewsQ = query(collection(db, "reviews"), where("userId", "==", targetUserId));
        const snapshot = await getCountFromServer(reviewsQ);
        return snapshot.data().count;
    }

    /**
     * Get badge-eligible review count with daily cap
     * Only the first MAX_REVIEWS_PER_DAY reviews each day count toward badges
     * This prevents users from spamming reviews to game the badge system
     */
    async getBadgeEligibleReviewCount(username: string): Promise<number> {
        const counts = await this.getBadgeEligibleReviewCounts([username]);
        return counts[username] || 0;
    }

    /** Read denormalized badge counters in batches (at most one query per 30 authors). */
    async getBadgeEligibleReviewCounts(usernames: string[]): Promise<Record<string, number>> {
        const uniqueUsernames = Array.from(new Set(usernames.map(value => value.trim()).filter(Boolean)));
        const counts: Record<string, number> = Object.fromEntries(uniqueUsernames.map(username => [username, 0]));
        if (uniqueUsernames.length === 0) return counts;

        await Promise.all(chunkValues(uniqueUsernames).map(async (usernameChunk) => {
            const usersQuery = query(collection(db, "users"), where("username", "in", usernameChunk));
            const snapshot = await getDocs(usersQuery);
            snapshot.docs.forEach((userDocument) => {
                const user = userDocument.data() as Partial<User>;
                if (!user.username) return;
                const count = Number(user.badgeEligibleReviewCount);
                counts[user.username] = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
            });
        }));

        return counts;
    }

    async getUserStats(username: string, knownUserId?: string): Promise<UserStatsResult> {
        let targetUserId = knownUserId?.trim() || "";

        if (!targetUserId && this.currentUser?.username.toLowerCase() === username.toLowerCase()) {
            targetUserId = this.currentUser.id;
        } else if (!targetUserId) {
            try {
                const userQuery = query(collection(db, "users"), where("username", "==", username));
                const userSnapshot = await getDocs(userQuery);
                if (userSnapshot.empty) {
                    const isPartial = userSnapshot.metadata.fromCache || userSnapshot.metadata.hasPendingWrites;
                    return {
                        ...(isPartial
                            ? EMPTY_PROFILE_STATS
                            : {
                                dialogsCount: 0,
                                watchedCount: 0,
                                watchlistCount: 0,
                                reviewsCount: 0,
                                followersCount: 0,
                            }),
                        isPartial,
                    };
                }
                targetUserId = userSnapshot.docs[0].id;
            } catch {
                return { ...EMPTY_PROFILE_STATS, isPartial: true };
            }
        }

        const storage = getProfileStatsStorage();
        const cached = readProfileStatsCache(storage, targetUserId);

        // A standalone PWA can render from `cachedUser` before Firebase Auth has
        // restored its persisted token. Do not start own-profile aggregates in
        // that window: permission failures would otherwise leave the one-shot
        // watched/watchlist values unresolved while live followers recover later.
        if (this.currentUser?.id === targetUserId) {
            try {
                const hasMatchingAuth = await authSessionService.waitForAuthenticatedUser(targetUserId);
                if (!hasMatchingAuth) return { ...cached, isPartial: true };
            } catch {
                return { ...cached, isPartial: true };
            }
        }

        const dialogsByUserIdQ = query(collection(db, "dialogs"), where("userId", "==", targetUserId));
        const dialogsByUsernameQ = query(collection(db, "dialogs"), where("username", "==", username));
        const watchedQ = query(collection(db, "user_movies"), where("userId", "==", targetUserId), where("status", "==", "watched"));
        const reviewsQ = query(collection(db, "reviews"), where("userId", "==", targetUserId));
        const watchlistQ = query(collection(db, "user_movies"), where("userId", "==", targetUserId), where("status", "==", "watchlist"));
        const followersQ = query(collection(db, "follows"), where("followingId", "==", targetUserId));

        const safeGetDocs = async (targetQuery: Query) => {
            try {
                return await getDocs(targetQuery);
            } catch {
                return null;
            }
        };

        const followersCountPromise = !this.currentUser
            ? Promise.resolve({ value: null, partial: false })
            : (async (): Promise<{ value: number | null; partial: boolean }> => {
                try {
                    const countSnapshot = await getCountFromServer(followersQ);
                    return { value: countSnapshot.data().count, partial: false };
                } catch {
                    const cachedSnapshot = await safeGetDocs(followersQ);
                    if (!cachedSnapshot) return { value: cached.followersCount, partial: true };
                    const snapshotCount = cachedSnapshot.size;
                    const isPartial = cachedSnapshot.metadata.fromCache
                        || cachedSnapshot.metadata.hasPendingWrites;
                    return {
                        value: isPartial
                            ? snapshotCount > 0 || cached.followersCount !== null
                                ? Math.max(snapshotCount, cached.followersCount ?? 0)
                                : null
                            : snapshotCount,
                        partial: isPartial,
                    };
                }
            })();

        const [dialogsByUserIdSnapshot, dialogsByUsernameSnapshot, watchedSnapshot, reviewsSnapshot, watchlistSnapshot, followersResult] = await Promise.all([
            safeGetDocs(dialogsByUserIdQ),
            safeGetDocs(dialogsByUsernameQ),
            safeGetDocs(watchedQ),
            safeGetDocs(reviewsQ),
            safeGetDocs(watchlistQ),
            followersCountPromise,
        ]);

        const { stats, partialByField } = resolveProfileCountSources({
            dialogsById: dialogsByUserIdSnapshot,
            dialogsByUsername: dialogsByUsernameSnapshot,
            watched: watchedSnapshot,
            reviews: reviewsSnapshot,
            watchlist: watchlistSnapshot,
        }, targetUserId, username, cached);
        stats.followersCount = followersResult.value;
        partialByField.followersCount = followersResult.partial;
        writeProfileStatsCache(storage, targetUserId, pickConfirmedProfileStats(stats, partialByField));
        return { ...stats, isPartial: Object.values(partialByField).some(Boolean) };
    }

    /** Cache first, then live server acknowledgements; no page switch is needed to recover. */
    subscribeToUserStats(
        username: string,
        userId: string,
        callback: (stats: UserStatsResult) => void,
    ): Unsubscribe {
        const storage = getProfileStatsStorage();
        let cached = readProfileStatsCache(storage, userId);
        let active = true;
        const unsubscribers: Unsubscribe[] = [];
        const sources: ProfileCountSources = {};
        callback({ ...cached, isPartial: true, isLoading: true });

        const publish = () => {
            if (!active) return;
            cached = readProfileStatsCache(storage, userId);
            const { stats, partialByField } = resolveProfileCountSources(sources, userId, username, cached);
            // Follower counts have their own live listener and must not hold up post/movie totals.
            stats.followersCount = null;
            cached = writeProfileStatsCache(storage, userId, pickConfirmedProfileStats(stats, partialByField));
            callback({ ...stats, isPartial: Object.entries(partialByField)
                .some(([key, partial]) => key !== 'followersCount' && partial),
                isLoading: Object.keys(sources).length < 5 });
        };
        const start = async () => {
            if (this.currentUser?.id === userId) {
                if (!await authSessionService.waitForAuthenticatedUser(userId) || !active) return;
            }
            if (!active) return;
            const queries = {
                dialogsById: query(collection(db, 'dialogs'), where('userId', '==', userId)),
                dialogsByUsername: query(collection(db, 'dialogs'), where('username', '==', username)),
                watched: query(collection(db, 'user_movies'), where('userId', '==', userId), where('status', '==', 'watched')),
                reviews: query(collection(db, 'reviews'), where('userId', '==', userId)),
                watchlist: query(collection(db, 'user_movies'), where('userId', '==', userId), where('status', '==', 'watchlist')),
            };
            for (const key of Object.keys(queries) as Array<keyof typeof queries>) {
                unsubscribers.push(onSnapshot(queries[key], { includeMetadataChanges: true }, snapshot => {
                    if (!active) return;
                    sources[key] = snapshot;
                    publish();
                }, error => {
                    if (!active) return;
                    console.warn('Profile count subscription is unavailable:', error);
                    sources[key] = null;
                    publish();
                }));
            }
        };
        void start().catch(error => {
            if (active) console.warn('Profile count subscription could not start:', error);
        });
        return () => {
            active = false;
            unsubscribers.forEach(unsubscribe => unsubscribe());
        };
    }

    async getTotalUserCount(): Promise<number> {
        const coll = collection(db, "users");
        const snapshot = await getDocs(coll);
        return snapshot.size;
    }

    // --- Notification Methods ---

    async getNotifications(userId: string): Promise<Notification[]> {
        return (await this.getNotificationsPage(userId)).notifications;
    }

    async getNotificationsPage(
        userId: string,
        cursor: NotificationPageCursor | null = null,
        pageSize = 30,
    ): Promise<PaginatedNotificationsResult> {
        const safePageSize = Math.max(1, Math.min(pageSize, 30));
        const constraints = [
            where("recipientId", "==", userId),
            orderBy("createdAt", "desc"),
            orderBy(documentId(), "desc"),
            ...(cursor ? [startAfter(cursor.createdAt, cursor.id)] : []),
            firestoreLimit(safePageSize),
        ];
        const snapshot = await getDocs(query(collection(db, "notifications"), ...constraints));
        const notifications = snapshot.docs.map(item => ({ ...item.data(), id: item.id } as Notification));
        const lastNotification = notifications.at(-1);
        return {
            notifications,
            cursor: lastNotification
                ? { id: lastNotification.id, createdAt: lastNotification.createdAt }
                : null,
            hasMore: notifications.length === safePageSize,
        };
    }

    subscribeToNotifications(userId: string, callback: (n: Notification[]) => void, onError?: (error: Error) => void): Unsubscribe {
        const q = query(
            collection(db, "notifications"),
            where("recipientId", "==", userId),
            orderBy("createdAt", "desc"),
            orderBy(documentId(), "desc"),
            firestoreLimit(30),
        );
        return onSnapshot(q, (snapshot) => {
            const notifications = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as Notification));
            callback(notifications);
        }, onError);
    }

    subscribeToUnreadNotificationCount(userId: string, callback: (count: number) => void): Unsubscribe {
        return subscribeWithSessionRecovery<number>((next, fail) => {
            const actors = watchNotificationActors((id, receive) => this.subscribeToUser(id, receive), rows => next(rows.length));
            const unreadQuery = query(
                collection(db, 'notifications'),
                where('recipientId', '==', userId),
                where('read', '==', false),
                firestoreLimit(30),
            );
            const unsubscribe = onSnapshot(unreadQuery,
                snapshot => actors.update(snapshot.docs.map(item => ({ ...item.data(), id: item.id } as Notification))), fail);
            return () => { unsubscribe(); actors.dispose(); };
        }, callback, error => console.error('Unread notification subscription failed:', error));
    }

    async markNotificationsAsRead(userId: string, notifications: readonly Notification[]): Promise<void> {
        if (this.currentUser?.id !== userId) throw new Error("Not authorized to update notifications");
        // The recipient-scoped feed has already supplied these document IDs.
        // A second ordered unread query adds an unnecessary index dependency
        // and can select notifications the member has not actually loaded.
        const ids = new Set(notifications
            .filter(notification => notification.recipientId === userId && !notification.read)
            .map(notification => notification.id));
        await Promise.all([...ids].map(async id => {
            try {
                await updateDoc(doc(db, "notifications", id), { read: true });
            } catch (error) {
                // A notification removed between its snapshot and this update
                // is already gone; never recreate it or fail the entire receipt.
                if ((error as { code?: string }).code !== 'not-found') throw error;
            }
        }));
    }
    // --- Admin Methods ---

    async getAllUsers(): Promise<User[]> {
        if (!this.currentUser?.isAdmin) throw new Error("Unauthorized");
        const q = query(collection(db, "users"));
        const snapshot = await getDocs(q);
        return snapshot.docs.map(d => ({ id: d.id, ...d.data() } as User));
    }

    async suspendUser(userId: string): Promise<void> {
        if (!canModerateContent(auth.currentUser?.uid) || this.currentUser?.id !== auth.currentUser?.uid) throw new Error("Unauthorized");
        if (userId === auth.currentUser.uid) throw new Error("You cannot suspend the moderation account");
        await updateDoc(doc(db, "users", userId), { isSuspended: true });
    }

    async unsuspendUser(userId: string): Promise<void> {
        if (!canModerateContent(auth.currentUser?.uid) || this.currentUser?.id !== auth.currentUser?.uid) throw new Error("Unauthorized");
        if (userId === auth.currentUser.uid) throw new Error("You cannot suspend the moderation account");
        await updateDoc(doc(db, "users", userId), { isSuspended: false });
    }

    async getAllContent(): Promise<any[]> {
        if (!this.currentUser?.isAdmin) throw new Error("Unauthorized");

        const dialogsQ = query(collection(db, "dialogs"), orderBy("createdAt", "desc"));
        const reviewsQ = query(collection(db, "reviews"), orderBy("createdAt", "desc"));

        const [dialogsSnap, reviewsSnap] = await Promise.all([
            getDocs(dialogsQ),
            getDocs(reviewsQ)
        ]);

        const dialogs = dialogsSnap.docs.map(d => ({ ...d.data(), id: d.id, type: 'dialog' }));
        const reviews = reviewsSnap.docs.map(d => ({ ...d.data(), id: d.id, type: 'review' }));

        // Combine and sort
        const allContent = [...dialogs, ...reviews].sort((a: any, b: any) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );

        return allContent;
    }

    async deleteContent(id: string, type: 'dialog' | 'review'): Promise<void> {
        if (!this.currentUser?.isAdmin) throw new Error("Unauthorized");

        if (type === 'dialog') {
            await this.deleteDialog(id);
        } else {
            // Assuming deleteReview exists or using generic delete
            await deleteDoc(doc(db, "reviews", id));
        }
    }

    /**
     * Get top movies by review count within a date range
     * Used for admin analytics dashboard
     * Includes rating breakdown (terrible, oneTimeWatch, recommended, thisIsCinema)
     */
    async getTopReviewedMovies(startDate: Date, endDate: Date): Promise<{
        movieId: string;
        movieTitle: string;
        moviePoster: string;
        reviewCount: number;
        ratingBreakdown: {
            terrible: number;      // rating 1
            oneTimeWatch: number;  // rating 2
            recommended: number;   // rating 3
            thisIsCinema: number;  // rating 4+
        };
    }[]> {
        if (!this.currentUser?.isAdmin) throw new Error("Unauthorized");

        // Query all reviews - we'll filter by date in memory to avoid composite index
        const reviewsQ = query(collection(db, "reviews"));
        const snapshot = await getDocs(reviewsQ);

        // Filter by date range and exclude retweets
        const startISO = startDate.toISOString();
        const endISO = endDate.toISOString();

        const movieCounts = new Map<string, {
            movieId: string;
            movieTitle: string;
            moviePoster: string;
            count: number;
            ratingBreakdown: {
                terrible: number;
                oneTimeWatch: number;
                recommended: number;
                thisIsCinema: number;
            };
        }>();

        snapshot.docs.forEach(doc => {
            const data = doc.data();
            // Skip retweets
            if (data.isRetweet) return;

            const createdAt = data.createdAt;
            if (createdAt && createdAt >= startISO && createdAt <= endISO) {
                const movieId = data.movieId;
                // Stars count as reviews, but must not masquerade as reaction votes.
                const rating = data.ratingMode === 'stars' ? 0 : data.rating || 0;
                if (movieId) {
                    const existing = movieCounts.get(movieId);
                    if (existing) {
                        existing.count++;
                        // Update rating breakdown
                        if (rating === 1) existing.ratingBreakdown.terrible++;
                        else if (rating === 2) existing.ratingBreakdown.oneTimeWatch++;
                        else if (rating === 3) existing.ratingBreakdown.recommended++;
                        else if (rating >= 4) existing.ratingBreakdown.thisIsCinema++;
                    } else {
                        const breakdown = { terrible: 0, oneTimeWatch: 0, recommended: 0, thisIsCinema: 0 };
                        if (rating === 1) breakdown.terrible = 1;
                        else if (rating === 2) breakdown.oneTimeWatch = 1;
                        else if (rating === 3) breakdown.recommended = 1;
                        else if (rating >= 4) breakdown.thisIsCinema = 1;

                        movieCounts.set(movieId, {
                            movieId,
                            movieTitle: data.movieTitle || 'Unknown Movie',
                            moviePoster: data.moviePoster || '',
                            count: 1,
                            ratingBreakdown: breakdown
                        });
                    }
                }
            }
        });

        // Convert to array, sort by count descending, take top 5
        const sortedMovies = Array.from(movieCounts.values())
            .sort((a, b) => b.count - a.count)
            .slice(0, 5)
            .map(m => ({
                movieId: m.movieId,
                movieTitle: m.movieTitle,
                moviePoster: m.moviePoster,
                reviewCount: m.count,
                ratingBreakdown: m.ratingBreakdown
            }));

        return sortedMovies;
    }

    /**
     * Get user reviews analytics for admin dashboard
     * Groups reviews by user, showing who reviewed what movies with what ratings
     * Supports filtering by rating type
     */
    async getUserReviewsAnalytics(startDate: Date, endDate: Date, ratingFilter?: 'all' | 'terrible' | 'oneTimeWatch' | 'recommended' | 'thisIsCinema'): Promise<{
        userId: string;
        displayName: string;
        username: string;
        avatar: string;
        reviewCount: number;
        movies: {
            movieId: string;
            movieTitle: string;
            moviePoster: string;
            rating: number;
            ratingLabel: string;
            createdAt: string;
        }[];
    }[]> {
        if (!this.currentUser?.isAdmin) throw new Error("Unauthorized");

        // Query all reviews - we'll filter by date in memory
        const reviewsQ = query(collection(db, "reviews"));
        const snapshot = await getDocs(reviewsQ);

        const startISO = startDate.toISOString();
        const endISO = endDate.toISOString();

        // Map filter to rating number
        const filterToRating: Record<string, number | null> = {
            'all': null,
            'terrible': 1,
            'oneTimeWatch': 2,
            'recommended': 3,
            'thisIsCinema': 4
        };

        const targetRating = ratingFilter ? filterToRating[ratingFilter] : null;

        // Group reviews by user
        const userReviews = new Map<string, {
            userId: string;
            displayName: string;
            username: string;
            avatar: string;
            movies: {
                movieId: string;
                movieTitle: string;
                moviePoster: string;
                rating: number;
                ratingLabel: string;
                createdAt: string;
            }[];
        }>();

        snapshot.docs.forEach(doc => {
            const data = doc.data();
            // Skip retweets
            if (data.isRetweet) return;

            const createdAt = data.createdAt;
            if (!createdAt || createdAt < startISO || createdAt > endISO) return;

            const rating = data.rating || 0;

            // Apply rating filter if set
            if (targetRating !== null) {
                if (data.ratingMode === 'stars') return;
                if (targetRating === 4) {
                    // THIS IS CINEMA is rating >= 4
                    if (rating < 4) return;
                } else if (rating !== targetRating) {
                    return;
                }
            }

            const userId = data.userId;
            if (!userId) return;

            const movieEntry = {
                movieId: data.movieId || '',
                movieTitle: data.movieTitle || 'Unknown Movie',
                moviePoster: data.moviePoster || '',
                rating: rating,
                ratingLabel: getReviewRatingLabel(rating, data.ratingMode).toUpperCase() || 'UNKNOWN',
                createdAt: createdAt
            };

            const existing = userReviews.get(userId);
            if (existing) {
                existing.movies.push(movieEntry);
            } else {
                userReviews.set(userId, {
                    userId,
                    displayName: data.userDisplayName || 'Unknown User',
                    username: data.userUsername || 'unknown',
                    avatar: data.userAvatar || '',
                    movies: [movieEntry]
                });
            }
        });

        // Convert to array, sort movies by date, and sort users by review count
        const result = Array.from(userReviews.values())
            .map(user => ({
                ...user,
                reviewCount: user.movies.length,
                movies: user.movies.sort((a, b) =>
                    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                )
            }))
            .sort((a, b) => b.reviewCount - a.reviewCount);

        return result;
    }

    // --- Prediction Methods (Receipts Engine Vault) ---

    /**
     * Create a new prediction (locked in the vault)
     * IMPORTANT: predictionText becomes immutable once created
     */
    async createPrediction(
        movieId: string,
        movieTitle: string,
        predictionText: string,
        moviePoster?: string,
        mediaType: 'movie' | 'tv' = 'movie'
    ): Promise<Prediction> {
        if (!this.currentUser) throw new Error("Not logged in");

        const predictionData = {
            userId: this.currentUser.id,
            movieId,
            movieTitle,
            moviePoster: moviePoster || null,
            mediaType,
            predictionText,
            createdAt: new Date().toISOString(),
            tmdbRefreshedAt: new Date().toISOString(),
            status: 'locked' as const,
            outcome: null,
            linkedReviewId: null
        };

        const docRef = await addDoc(collection(db, "predictions"), predictionData);
        return { id: docRef.id, ...predictionData };
    }

    /**
     * Get a single prediction by ID
     */
    async getPrediction(id: string): Promise<Prediction | null> {
        try {
            const docRef = doc(db, "predictions", id);
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                return { id: docSnap.id, ...docSnap.data() } as Prediction;
            }
        } catch (e) {
            console.error("Error fetching prediction:", e);
        }
        return null;
    }

    /**
     * Get all predictions for a specific user
     */
    async getUserPredictions(userId: string): Promise<Prediction[]> {
        const q = query(
            collection(db, "predictions"),
            where("userId", "==", userId)
        );
        const querySnapshot = await getDocs(q);
        const predictions = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Prediction));
        // Sort by createdAt desc in JS to avoid composite index requirement
        return predictions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    /**
     * Get all predictions for a specific movie
     */
    async getMoviePredictions(movieId: string): Promise<Prediction[]> {
        const q = query(
            collection(db, "predictions"),
            where("movieId", "==", movieId),
            orderBy("createdAt", "desc")
        );
        const querySnapshot = await getDocs(q);
        return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Prediction));
    }

    /**
     * Delete a prediction
     */
    async deletePrediction(predictionId: string): Promise<void> {
        if (!this.currentUser) throw new Error("Not logged in");

        const predictionRef = doc(db, "predictions", predictionId);
        const predictionSnap = await getDoc(predictionRef);

        if (!predictionSnap.exists()) throw new Error("Prediction not found");

        if (predictionSnap.data().userId !== this.currentUser.id) {
            throw new Error("Unauthorized");
        }

        await deleteDoc(predictionRef);
    }

    /**
     * Reveal a prediction with outcome (used when user reviews the movie)
     * Only status, outcome, and linkedReviewId can be updated
     */
    async revealPrediction(
        predictionId: string,
        outcome: 'correct' | 'incorrect',
        linkedReviewId: string
    ): Promise<Prediction> {
        if (!this.currentUser) throw new Error("Not logged in");

        const predictionRef = doc(db, "predictions", predictionId);
        const predictionSnap = await getDoc(predictionRef);

        if (!predictionSnap.exists()) {
            throw new Error("Prediction not found");
        }

        const predictionData = predictionSnap.data() as Prediction;

        if (predictionData.userId !== this.currentUser.id) {
            throw new Error("Unauthorized: You can only reveal your own predictions");
        }

        if (predictionData.status === 'revealed') {
            throw new Error("Prediction has already been revealed");
        }

        await updateDoc(predictionRef, {
            status: 'revealed',
            outcome,
            linkedReviewId
        });

        return {
            ...predictionData,
            id: predictionId,
            status: 'revealed',
            outcome,
            linkedReviewId
        };
    }

    /**
     * Auto-reveal all locked predictions for a movie when user marks it as watched or reviews it
     * This is called automatically by setUserMovieStatus (watched) and addReview
     */
    async autoRevealPredictionsForMovie(movieId: string): Promise<void> {
        if (!this.currentUser) return;

        try {
            // Get all locked predictions for this user and movie
            const q = query(
                collection(db, "predictions"),
                where("userId", "==", this.currentUser.id),
                where("movieId", "==", movieId),
                where("status", "==", "locked")
            );
            const querySnapshot = await getDocs(q);

            // Reveal each prediction
            const revealPromises = querySnapshot.docs.map(doc =>
                updateDoc(doc.ref, { status: 'revealed' })
            );

            await Promise.all(revealPromises);
            console.log(`Auto-revealed ${querySnapshot.size} predictions for movie ${movieId}`);
        } catch (error) {
            console.error("Failed to auto-reveal predictions:", error);
        }
    }
}

export const mockDb = new FirebaseStorage();
