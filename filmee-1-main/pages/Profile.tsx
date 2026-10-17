import { useOpenReview } from '../components/ReviewNavigation';
import { openTitle, openReviewTitle } from '../utils/titleNavigation';
import { useSavedProfilePhoto } from '../hooks/useSavedProfilePhoto';
import { canModerateContent } from '../utils/moderation';
import { homeFeedStore } from '../utils/homeFeedStore';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import { useRouteVisible, useRouteVisibleRef } from '../components/RouteVisibility';
import { profilePath, profileShareUrl } from '../utils/profileNavigation';
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, useReducer, useMemo } from "react";
import { ProfileShareSheet } from '../components/ProfileShareSheet';
import type { ProfileCardData } from '../shared/profileShareCard';
import { ConfirmationModal } from "../components/ConfirmationModal";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, CircleCheckBig, Bookmark, LogOut, Camera, Users, RefreshCw, Lock, Instagram, Rows3, Film, Pencil, Link2, ChevronDown, ShieldCheck, Ban } from "lucide-react";
import { LEADERBOARD_APPROVER_ID } from '../utils/leaderboardContest';
import { Button, Modal, ModalContent } from "../components/ui";
import { mockDb } from "../mockDb";
import { User, Dialog, UserMovie, MovieInterest, Review, Prediction, ConversationContentType, ConversationTarget } from "../types";
import { motion } from "framer-motion";

import { TweetDetail } from "../components/TweetDetail";
import {
    ConversationComposer,
    conversationTargetFromDialog,
    conversationTargetFromReview,
} from "../components/ConversationComposer";
import { ProfileSettingsModal } from "../components/ProfileSettingsModal";
import { formatRelativeTime } from "../utils/dateUtils";
import { CineMatchModals } from "../components/CineMatchModals";
import { calculateCineMatch, CineMatchResult } from "../utils/cineMatch";
import { VerificationBadge } from "../components/VerificationBadge";
import { Dropdown } from "../components/Dropdown";
import { ProfileActionsMenu } from "../components/ProfileActionsMenu";
import { ComposeDialog } from "../components/ComposeDialog";
import { FollowButton } from "../components/FollowButton";
import { ImageCropperModal } from "../components/ImageCropperModal";
import { getCanonicalReviewId } from "../utils/reviewLinks";
import { getRepostActivityUpdates, reconcileRepostActivity, subscribeToRepostActivity } from "../utils/postActivityEvents";
import { isViewerOwnedRepost } from "../utils/feedDiversityUtils";
import { GlassFeedCard } from "../components/GlassFeedCard";
import { ActivityFeedLoader } from "../components/ActivityFeedLoader";
import { TwitterXIcon } from "../components/SocialLinksModal";
import { SignupCTA } from "../components/SignupCTA";
import { ImageWithFallback } from "../components/ImageWithFallback";
import { Logo } from "../components/Logo";
import { ProfileInterestRail } from "../components/ProfileInterestRail";
import { getOriginalPostAuthorId } from "../utils/postOwnership";
import { getUserFacingError } from "../utils/userFacingError";
import { withDeadline } from '../utils/asyncRequest';
import { showAppConfirm, showAppToast } from "../components/NetworkProvider";
import { useSessionViewState } from "../utils/useSessionViewState";
import {
    EMPTY_PROFILE_STATS,
    mergeProfileStats,
    ProfileStats,
    resolveDisplayPostCount,
    readProfileStatsCache,
} from "../utils/profileStats";

// Guest mode content limit
const GUEST_CONTENT_LIMIT = 5;
const ACTIVITY_BATCH_SIZE = 20;
type ProfileTab = "activity" | "watched" | "watchlist" | "predictions";
const isProfileTab = (value: unknown): value is ProfileTab => ['activity', 'watched', 'watchlist', 'predictions'].includes(value as string);
const isActivityCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= ACTIVITY_BATCH_SIZE;
type ProfileLoadStatus = 'loading' | 'ready' | 'partial' | 'unavailable';
type IsCurrentProfileRequest = () => boolean;

function cachedStats(userId?: string): ProfileStats {
    if (!userId) return { ...EMPTY_PROFILE_STATS };
    try { return readProfileStatsCache(window.localStorage, userId); }
    catch { return { ...EMPTY_PROFILE_STATS }; }
}



export default function ProfilePage() {
    const { username, userId } = useParams<{ username: string; userId: string }>();
    const routeVisible = useRouteVisible();
    const routeVisibleRef = useRouteVisibleRef();
    const viewer = mockDb.currentUser;
    const viewKey = `profile:${viewer?.id ?? 'guest'}:${userId ? `id:${userId}` : (username ?? viewer?.username ?? 'own').toLowerCase()}`;
    const [user, setUser] = useState<User | null>(null);
    const { avatarSrc, showSavedPhoto } = useSavedProfilePhoto(user?.id, user?.profileImageUrl);
    const isModerator = canModerateContent(viewer?.id);
    const [moderationPending, setModerationPending] = useState(false);
    const moderationPendingRef = useRef(false);
    const deletingActivityRef = useRef(new Set<string>());
    const [hasConfirmedActivityDeletion, setHasConfirmedActivityDeletion] = useState(false);
    const [isOwnProfile, setIsOwnProfile] = useState(true);
    const [isGuest, setIsGuest] = useState(false);
    const [activeTab, setActiveTab] = useSessionViewState<ProfileTab>(`${viewKey}:tab`, "activity", isProfileTab);
    const [dialogs, setDialogs] = useState<Dialog[]>([]);
    const [reviews, setReviews] = useState<Review[]>([]);
    const [legacyDialogs, setLegacyDialogs] = useState<Dialog[]>([]);
    const [legacyReviews, setLegacyReviews] = useState<Review[]>([]);
    const [pendingRepostUndos, setPendingRepostUndos] = useState<Set<string>>(() => new Set());
    const [activityRepostError, setActivityRepostError] = useState<string | null>(null);
    const [, refreshRepostActivity] = useReducer((version: number) => version + 1, 0);
    const [visibleActivityCount, setVisibleActivityCount] = useSessionViewState(`${viewKey}:activity-count`, ACTIVITY_BATCH_SIZE, isActivityCount);
    const [currentMovies, setMovies] = useState<UserMovie[]>([]);
    const [currentMoviesLoadStatus, setMoviesLoadStatus] = useState<ProfileLoadStatus>('loading');
    const [profileError, setProfileError] = useState(false);
    const [movieInterests, setMovieInterests] = useState<MovieInterest[]>([]);
    const [stats, setStats] = useState<ProfileStats>(() => ({ ...EMPTY_PROFILE_STATS }));
    const [isFollowing, setIsFollowing] = useState(false);
    const [followers, setFollowers] = useState<User[]>([]);
    const [statsLoadStatus, setStatsLoadStatus] = useState<ProfileLoadStatus>('loading');
    const [followersLoadStatus, setFollowersLoadStatus] = useState<ProfileLoadStatus>('loading');
    const [dialogsLoadStatus, setDialogsLoadStatus] = useState<ProfileLoadStatus>('loading');
    const [reviewsLoadStatus, setReviewsLoadStatus] = useState<ProfileLoadStatus>('loading');
    const [isFollowersModalOpen, setIsFollowersModalOpen] = useState(false);
    const [predictions, setPredictions] = useState<Prediction[]>([]);

    const [tweetDetailData, setTweetDetailData] = useState<Dialog | null>(null);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isProfileShareOpen, setIsProfileShareOpen] = useState(false);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [dataVersion, setDataVersion] = useState(0);
    const libraryPages = useRef(new Map<string, { movies: UserMovie[]; loaded: boolean }>());
    const moviesScope = useRef<string | undefined>(undefined);
    const libraryKey = `${user?.id}:${activeTab}`;
    const movies = moviesScope.current === libraryKey ? currentMovies : libraryPages.current.get(libraryKey)?.movies ?? [];
    const moviesLoadStatus = moviesScope.current === libraryKey ? currentMoviesLoadStatus
        : libraryPages.current.get(libraryKey)?.loaded ? 'ready' : 'loading';
    useNetworkRevalidation(() => setDataVersion(version => version + 1));

    // Edit State
    const [isComposeOpen, setIsComposeOpen] = useState(false);
    const [dialogToEdit, setDialogToEdit] = useState<Dialog | null>(null);
    const [conversationTarget, setConversationTarget] = useState<ConversationTarget | null>(null);

    const [confirmationModal, setConfirmationModal] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        action: () => Promise<void>;
        isDestructive: boolean;
    }>({
        isOpen: false,
        title: "",
        message: "",
        action: async () => { },
        isDestructive: false
    });

    // Compatibility Score State
    // Cine Match State
    const [cineMatchData, setCineMatchData] = useState<CineMatchResult | null>(null);
    const [isCineMatchModalOpen, setIsCineMatchModalOpen] = useState(false);

    const navigate = useNavigate();
    const openReviewPage = useOpenReview();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const profileRouteGenerationRef = useRef(0);
    const profileLoadGenerationRef = useRef(0);
    // Pin a successfully resolved handle route to its account for this visit.
    // A later rename (or reuse of the old handle) must not change its identity.
    const resolvedProfileIdRef = useRef<string | undefined>(undefined);

    useEffect(() => () => { profileRouteGenerationRef.current += 1; }, []);

    useLayoutEffect(() => {
        // Profile routes reuse this component. Invalidate every outstanding lookup and
        // subscription callback before clearing state for the next profile identity.
        profileRouteGenerationRef.current += 1;
        profileLoadGenerationRef.current += 1;
        const me = mockDb.currentUser;
        const initialUser = me && (userId ? me.id === userId : !username || me.username.toLowerCase() === username.toLowerCase()) ? me : null;
        resolvedProfileIdRef.current = initialUser?.id;
        setUser(initialUser);
        setProfileError(false);
        setStats(cachedStats(initialUser?.id));
        setDialogs([]);
        setReviews([]);
        setLegacyDialogs([]);
        setLegacyReviews([]);
        setActivityRepostError(null);
        setHasConfirmedActivityDeletion(false);
        setFollowers([]);
        setMovies([]);
        libraryPages.current.clear();
        moviesScope.current = undefined;
        setMovieInterests([]);
        setPredictions([]);
        setIsFollowing(false);
        setCineMatchData(null);
        setTweetDetailData(null);
        setIsFollowersModalOpen(false);
        setIsProfileShareOpen(false);
        setStatsLoadStatus('loading');
        setDialogsLoadStatus('loading');
        setReviewsLoadStatus('loading');
        setFollowersLoadStatus('loading');
    }, [username, userId]);

    const loadProfile = useCallback(async (isCurrent: IsCurrentProfileRequest) => {
        const currentUser = await withDeadline(mockDb.getMe());
        if (!isCurrent()) return;
        const resolvedUserId = userId || resolvedProfileIdRef.current;

        // Guest mode: allow viewing public profiles without login
        if (!currentUser) {
            if (username || userId) {
                // Guest viewing a public profile
                const profileUser = await withDeadline(resolvedUserId ? mockDb.getUser(resolvedUserId) : mockDb.getUserByUsername(username!));
                if (!isCurrent()) return;
                if (!profileUser) {
                    navigate('/');
                    return;
                }
                resolvedProfileIdRef.current = profileUser.id;
                setIsGuest(previous => isCurrent() ? true : previous);
                setUser(previous => isCurrent() ? profileUser : previous);
                setStats(previous => isCurrent() ? mergeProfileStats(previous, cachedStats(profileUser.id)) : previous);
                setIsOwnProfile(previous => isCurrent() ? false : previous);

                return;
            } else {
                // Guest trying to access /profile without username - redirect to landing
                navigate('/');
                return;
            }
        }

        setIsGuest(previous => isCurrent() ? false : previous);

        let profileUser: User | null = null;
        let isOwn = true;

        if (username || userId) {
            profileUser = await withDeadline(resolvedUserId ? mockDb.getUser(resolvedUserId) : mockDb.getUserByUsername(username!));
            if (!isCurrent()) return;
            if (!profileUser) {
                showAppToast(username && !resolvedUserId ? `We could not find @${username}.` : 'This profile is no longer available.', 'error');
                navigate('/home');
                return;
            }
            isOwn = currentUser.id === profileUser.id;
        } else {
            profileUser = currentUser;
            isOwn = true;
        }

        resolvedProfileIdRef.current = profileUser.id;
        setUser(previous => isCurrent() ? profileUser : previous);
        setStats(previous => isCurrent() ? mergeProfileStats(previous, cachedStats(profileUser.id)) : previous);
        setIsOwnProfile(previous => isCurrent() ? isOwn : previous);

        if (!isOwn) {
            // New Cine Match Logic
            try {
                const data = await calculateCineMatch(currentUser.id, profileUser.id);
                setCineMatchData(previous => isCurrent() ? data : previous);
            } catch (e) {
                console.error("Cine Match Error", e);
            }
        } else {
            setCineMatchData(previous => isCurrent() ? null : previous);
        }

        if (!isOwn && profileUser) {
            const following = await mockDb.isFollowing(profileUser.id);
            setIsFollowing(previous => isCurrent() ? following : previous);
        }

    }, [navigate, username, userId]);

    useEffect(() => {
        if (!routeVisible) return;
        const routeGeneration = profileRouteGenerationRef.current;
        const loadGeneration = ++profileLoadGenerationRef.current;
        let active = true;
        const isCurrent = () => active
            && routeVisibleRef.current
            && routeGeneration === profileRouteGenerationRef.current
            && loadGeneration === profileLoadGenerationRef.current;

        setProfileError(false);
        void loadProfile(isCurrent).catch(error => {
            if (isCurrent()) {
                console.warn('Profile could not be loaded:', error);
                setProfileError(true);
            }
        });
        return () => {
            active = false;
        };
    }, [loadProfile, dataVersion, routeVisible]);

    useEffect(() => {
        if (!user) return;
        const routeGeneration = profileRouteGenerationRef.current;
        let active = true;
        const unsubscribe = mockDb.subscribeToUserStats(user.username, user.id, refreshed => {
            if (!active || routeGeneration !== profileRouteGenerationRef.current) return;
            setStats(previous => mergeProfileStats(previous, refreshed));
            setStatsLoadStatus(refreshed.isLoading ? 'loading' : refreshed.isPartial ? 'partial' : 'ready');
        });
        return () => { active = false; unsubscribe(); };
    }, [user?.id, user?.username, dataVersion]);

    useEffect(() => {
        if (!user || (activeTab !== 'watched' && activeTab !== 'watchlist')) return;
        let active = true;
        const key = `${user.id}:${activeTab}`;
        moviesScope.current = key;
        const cached = libraryPages.current.get(key);
        setMovies(cached?.movies ?? []);
        setMoviesLoadStatus(cached?.loaded ? 'ready' : 'loading');
        const timer = window.setTimeout(() => { if (active) setMoviesLoadStatus('unavailable'); }, 12_000);
        const unsubscribe = mockDb.subscribeToUserMovies(user.id, activeTab, (m, loaded = true) => {
            if (!active) return;
            if (!loaded && libraryPages.current.get(key)?.loaded) return;
            libraryPages.current.set(key, {movies: m, loaded});
            setMovies(m);
            if (loaded) { window.clearTimeout(timer); setMoviesLoadStatus('ready'); }
        }, error => {
            console.warn(`Profile ${activeTab} is unavailable:`, error);
            if (active) { window.clearTimeout(timer); setMoviesLoadStatus('unavailable'); }
        });
        return () => { active = false; window.clearTimeout(timer); unsubscribe(); };
    }, [user?.id, activeTab, dataVersion]);

    useEffect(() => {
        if (!user) return;
        let active = true;
        if (typeof mockDb.subscribeToUserMovieInterests === 'function') {
            const unsubscribe = mockDb.subscribeToUserMovieInterests(user.id,
                interests => { if (active) setMovieInterests(interests); },
                error => { if (active) console.warn('Profile interests are unavailable:', error); });
            return () => { active = false; unsubscribe(); };
        }
        // Browser fixtures that stub the older read API still exercise the rail.
        if (typeof mockDb.getUserMovieInterests === 'function') {
            void mockDb.getUserMovieInterests(user.id)
                .then(interests => { if (active) setMovieInterests(interests); })
                .catch(error => { if (active) console.warn('Profile interests are unavailable:', error); });
        }
        return () => { active = false; };
    }, [user?.id, user?.username, dataVersion]);

    useEffect(() => {
        if (activeTab !== 'activity' || !user) return;
        const routeGeneration = profileRouteGenerationRef.current;
        let active = true;
        const isCurrent = () => active && routeGeneration === profileRouteGenerationRef.current;
        setDialogsLoadStatus('loading');
        const timer = window.setTimeout(() => { if (isCurrent()) setDialogsLoadStatus('unavailable'); }, 12_000);
        const unsubscribe = mockDb.subscribeToUserDialogs(user.id, user.username, value => {
            if (!isCurrent()) return;
            window.clearTimeout(timer);
            setDialogs(value);
            setDialogsLoadStatus('ready');
        }, error => {
            if (!isCurrent()) return;
            window.clearTimeout(timer);
            console.warn('Profile dialogs are unavailable:', error);
            setDialogsLoadStatus('unavailable');
        });
        return () => { active = false; window.clearTimeout(timer); unsubscribe(); };
    }, [activeTab, user?.id, user?.username, dataVersion]);

    useEffect(() => {
        if (activeTab === 'activity' && user) {
            const routeGeneration = profileRouteGenerationRef.current;
            let active = true;
            const isCurrent = () => active && routeGeneration === profileRouteGenerationRef.current;
            setReviewsLoadStatus('loading');
            const timer = window.setTimeout(() => { if (isCurrent()) setReviewsLoadStatus('unavailable'); }, 12_000);
            const unsub = mockDb.subscribeToUserReviews(user.id, (r) => {
                if (!isCurrent()) return;
                window.clearTimeout(timer);
                setReviews(previous => isCurrent() ? r : previous);
                setReviewsLoadStatus(previous => isCurrent() ? 'ready' : previous);
            }, error => {
                window.clearTimeout(timer);
                if (isCurrent()) console.warn('Profile reviews are unavailable:', error);
                setReviewsLoadStatus(previous => isCurrent() ? 'unavailable' : previous);
            }, user.username);
            return () => {
                active = false;
                window.clearTimeout(timer);
                unsub();
            };
        }
    }, [activeTab, user?.id, user?.username, dataVersion]);

    useEffect(() => {
        if (activeTab !== 'activity' || !user || typeof mockDb.subscribeToLegacyReposts !== 'function') return;
        const routeGeneration = profileRouteGenerationRef.current;
        let active = true;
        const isCurrent = () => active && routeGeneration === profileRouteGenerationRef.current;
        const stopDialogs = mockDb.subscribeToLegacyReposts('dialogs', user.id, user.username, posts => {
            if (isCurrent()) setLegacyDialogs(posts as Dialog[]);
        }, error => console.warn('Older dialog reposts are unavailable:', error));
        const stopReviews = mockDb.subscribeToLegacyReposts('reviews', user.id, user.username, posts => {
            if (isCurrent()) setLegacyReviews(posts as Review[]);
        }, error => console.warn('Older review reposts are unavailable:', error));
        return () => { active = false; stopDialogs(); stopReviews(); };
    }, [activeTab, user?.id, user?.username, dataVersion]);

    useEffect(() => {
        if (!user || isGuest || !isOwnProfile || mockDb.currentUser?.id !== user.id) return;
        return subscribeToRepostActivity(update => {
            if (update.userId === user.id && mockDb.currentUser?.id === user.id) refreshRepostActivity();
        });
    }, [user?.id, isGuest, isOwnProfile]);

    useEffect(() => {
        if (user && !isGuest) {
            const routeGeneration = profileRouteGenerationRef.current;
            let active = true;
            const isCurrent = () => active && routeGeneration === profileRouteGenerationRef.current;
            setFollowersLoadStatus('loading');
            const unsub = mockDb.subscribeToFollowers(user.id, (count, followersList, followerProfilesHydrated) => {
                if (!isCurrent()) return;
                if (count !== null) {
                    setStats(previous => isCurrent()
                        ? { ...previous, followersCount: count }
                        : previous);
                }
                if (followerProfilesHydrated) {
                    setFollowers(previous => isCurrent() ? followersList : previous);
                }
                if (!followerProfilesHydrated) {
                    setFollowersLoadStatus(previous => isCurrent() ? 'loading' : previous);
                } else if (count === 0 || (count !== null && followersList.length >= count)) {
                    setFollowersLoadStatus(previous => isCurrent() ? 'ready' : previous);
                } else if (followersList.length > 0) {
                    setFollowersLoadStatus(previous => isCurrent() ? 'partial' : previous);
                } else {
                    setFollowersLoadStatus(previous => isCurrent() ? 'unavailable' : previous);
                }
            }, () => {
                setFollowersLoadStatus(previous => isCurrent() ? 'unavailable' : previous);
            });
            return () => {
                active = false;
                unsub();
            };
        }
    }, [isGuest, user?.id]);

    // Fetch predictions when tab is active
    useEffect(() => {
        if (activeTab === 'predictions' && user) {
            const routeGeneration = profileRouteGenerationRef.current;
            let active = true;
            const isCurrent = () => active && routeGeneration === profileRouteGenerationRef.current;
            console.log('Fetching predictions for user:', user.id);
            setPredictions([]);
            mockDb.getUserPredictions(user.id).then(preds => {
                if (!isCurrent()) return;
                console.log('Predictions fetched:', preds);
                setPredictions(previous => isCurrent() ? preds : previous);
            }).catch(err => console.error('Failed to fetch predictions:', err));
            return () => {
                active = false;
            };
        }
    }, [activeTab, user?.id, user?.username, dataVersion]);

    const handleLogout = async () => {
        await mockDb.logout();
        navigate('/');
    };

    const handleCopyProfileLink = async () => {
        try {
            await navigator.clipboard.writeText(profileShareUrl(user?.id, user?.username || username));
            showAppToast('Profile link copied.', 'success');
        } catch {
            showAppToast('We could not copy the profile link.', 'error');
        }
        setIsProfileShareOpen(true);
    };

    const [selectedImage, setSelectedImage] = useState<string | null>(null);
    const [isCropperOpen, setIsCropperOpen] = useState(false);

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file && user) {
            if (file.size > 5 * 1024 * 1024) {
                showAppToast('Choose an image smaller than 5 MB.', 'error');
                return;
            }

            const reader = new FileReader();
            reader.onloadend = () => {
                setSelectedImage(reader.result as string);
                setIsCropperOpen(true);
            };
            reader.readAsDataURL(file);
        }
        // Reset input so same file can be selected again
        if (e.target) e.target.value = '';
    };

    const handleCropSave = async (blob: Blob) => {
        if (!user) throw new Error('Your profile is not ready yet. Please try again.');
        const ownerId = user.id;
        const generation = profileRouteGenerationRef.current;
        const file = new File([blob], "profile.jpg", { type: "image/jpeg" });
        // Only finish after BOTH durable writes succeed. Historical avatar
        // copies are updated separately and never hold the editor open.
        const downloadUrl = await mockDb.uploadImage(file, `profile_images/${ownerId}.jpg`);
        const profileImageUrl = `${downloadUrl}${downloadUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;
        await mockDb.updateUser(ownerId, { profileImageUrl }, { waitForContentSync: false });
        if (generation !== profileRouteGenerationRef.current) return;
        showSavedPhoto(ownerId, profileImageUrl, blob);
        setUser(prev => prev?.id === ownerId ? { ...prev, profileImageUrl } : prev);
        setIsCropperOpen(false);
        setSelectedImage(null);
    };

    const handleModeration = async () => {
        if (!user || !isModerator || isOwnProfile || moderationPendingRef.current) return;
        const target = user;
        const generation = profileRouteGenerationRef.current;
        moderationPendingRef.current = true;
        setIsMenuOpen(false);
        setModerationPending(true);
        try {
            const restore = Boolean(target.isSuspended);
            const accepted = await showAppConfirm({
                title: restore ? 'Restore account?' : 'Suspend account?',
                message: restore ? `Allow @${target.username} to use their account again?`
                    : `Suspend @${target.username}? They will be unable to post or interact until you restore their account. Existing posts remain unless you delete them.`,
                confirmLabel: restore ? 'Restore account' : 'Suspend account',
                tone: restore ? 'default' : 'destructive',
            });
            if (!accepted) return;
            if (restore) await mockDb.unsuspendUser(target.id);
            else await mockDb.suspendUser(target.id);
            if (generation === profileRouteGenerationRef.current) {
                setUser(previous => previous?.id === target.id ? { ...previous, isSuspended: !restore } : previous);
            }
            showAppToast(restore ? 'Account restored.' : 'Account suspended.', 'success');
        } catch (error) {
            showAppToast(getUserFacingError(error, 'The account could not be updated. Please try again.'), 'error');
        } finally {
            moderationPendingRef.current = false;
            setModerationPending(false);
        }
    };

    const handleSaveSettings = async (
        displayName: string,
        username: string,
        email: string,
        bio: string,
        instagramUrl: string,
        twitterUrl: string,
    ) => {
        if (!user) return;

        if (email !== user.email) {
            await mockDb.updateUserEmail(email);
            showAppToast('Email updated. Sign in again with your new address.', 'success');
            await handleLogout();
            return;
        }

        // Use updateUsername if username or displayName changed (propagates to all content)
        if (username !== user.username || displayName !== user.displayName) {
            await mockDb.updateUsername(user.id, username, displayName);
        }

        // Update profile-only fields separately (they do not need post propagation).
        if (bio !== user.bio || instagramUrl !== (user.instagramUrl || '') || twitterUrl !== (user.twitterUrl || '')) {
            await mockDb.updateUser(user.id, { bio, instagramUrl, twitterUrl });
        }

        setDataVersion(v => v + 1);
    };

    const handleDeleteAccount = async (password: string, onProgress: (message: string) => void) => {
        await mockDb.deleteAccount(password, onProgress);
        window.location.href = '/';
    };

    const handleComposeSubmit = async (
        text: string,
        id?: string,
        imageUrl?: string | null,
        videoData?: any,
        movieTags?: any[]
    ) => {
        if (id) {
            // `null` intentionally clears existing image media; `undefined` leaves it unchanged.
            await mockDb.updateDialog(id, text, imageUrl, videoData, movieTags);
        } else {
            await mockDb.createDialog(text, imageUrl || undefined, videoData, movieTags);
        }
        setDataVersion(v => v + 1);
        setIsComposeOpen(false);
        setDialogToEdit(null);
    };

    const handleDeleteDialog = async (id: string) => {
        const generation = profileRouteGenerationRef.current;
        setConfirmationModal({
            isOpen: true,
            title: "Delete Post",
            message: "This post will be permanently removed from feeds and profile activity, including its attachments.",
            isDestructive: true,
            action: async () => {
                const key = `dialog:${id}`;
                if (deletingActivityRef.current.has(key)) return;
                deletingActivityRef.current.add(key);
                try {
                    await mockDb.deleteDialog(id);
                    if (viewer) {
                        homeFeedStore.removePost(viewer.id, 'dialog', id);
                        homeFeedStore.confirmPostDeletion(viewer.id, 'dialog', id);
                    }
                    if (generation !== profileRouteGenerationRef.current) return;
                    setHasConfirmedActivityDeletion(true);
                    setDialogs(previous => previous.filter(post => post.id !== id && post.originalId !== id));
                } catch (error) {
                    showAppToast(getUserFacingError(error, 'We could not delete that post.'), 'error');
                } finally {
                    deletingActivityRef.current.delete(key);
                }
            }
        });
    };

    const updateActivityRepost = async (
        collection: 'dialogs' | 'reviews', post: Dialog | Review, shouldRepost: boolean, write: () => Promise<void>,
    ) => {
        if (shouldRepost || !isOwnProfile || !user || isGuest) return write();
        const originalId = post.isRetweet && post.originalId ? post.originalId : post.id;
        const pendingKey = `${user.id}:${collection}:${originalId}`;
        setActivityRepostError(null);
        setPendingRepostUndos(previous => new Set(previous).add(pendingKey));
        try {
            await write();
        } catch (error) {
            // The tapped repost card is hidden while the write runs, so its own
            // error message cannot be seen if the request fails.
            setActivityRepostError("Couldn't update repost. Please try again.");
            throw error;
        } finally {
            setPendingRepostUndos(previous => {
                const next = new Set(previous);
                next.delete(pendingKey);
                return next;
            });
        }
    };

    const updateCommentCount = (contentType: ConversationContentType, contentId: string, delta: number) => {
        const updateCount = <T extends { id: string; comments?: number }>(item: T): T => (
            item.id === contentId
                ? { ...item, comments: Math.max(0, (item.comments || 0) + delta) }
                : item
        );

        if (contentType === 'dialog') {
            setDialogs((items) => items.map(updateCount));
            setTweetDetailData((item) => item ? updateCount(item) : item);
        } else {
            setReviews((items) => items.map(updateCount));
        }
    };

    const handleDeletePrediction = async (predictionId: string) => {
        setConfirmationModal({
            isOpen: true,
            title: "Delete Prediction",
            message: "Are you sure you want to delete this prediction? This cannot be undone.",
            isDestructive: true,
            action: async () => {
                try {
                    await mockDb.deletePrediction(predictionId);
                    // Refresh predictions
                    if (user) {
                        const updatedPredictions = await mockDb.getUserPredictions(user.id);
                        setPredictions(updatedPredictions);
                    }
                } catch (e: any) {
                    console.error('Failed to delete prediction', e);
                    showAppToast('We could not delete that prediction.', 'error');
                }
            }
        });
    };



    const handleFollow = async () => {
        if (!user) return;

        // Optimistic Update
        const previousState = isFollowing;
        setIsFollowing(!previousState);

        try {
            if (previousState) {
                await mockDb.unfollowUser(user.id);
            } else {
                await mockDb.followUser(user.id);
            }
        } catch (error) {
            console.error("Failed to toggle follow", error);
            // Revert on failure
            setIsFollowing(previousState);
            showAppToast('We could not update that follow yet.', 'error');
        }
    };

    const visibleOriginalActivityCount = dialogs.filter(dialog => !dialog.isRetweet).length
        + reviews.filter(review => !review.isRetweet).length;
    // Acknowledged deletion plus complete live Activity queries can prove an
    // empty profile before cached aggregate counts catch up.
    const confirmedEmptyAfterDeletion = hasConfirmedActivityDeletion && activeTab === 'activity'
        && dialogsLoadStatus === 'ready' && reviewsLoadStatus === 'ready' && visibleOriginalActivityCount === 0;
    const displayPostCount = confirmedEmptyAfterDeletion
        ? { value: 0, isLowerBound: false }
        : resolveDisplayPostCount(stats, visibleOriginalActivityCount);
    const profileCard = useMemo<ProfileCardData>(() => ({
        username: user?.username || '', displayName: user?.displayName || '', bio: user?.bio,
        avatar: avatarSrc, badge: user?.verificationBadge,
        posts: displayPostCount.value, postsLowerBound: displayPostCount.isLowerBound,
        watched: stats.watchedCount, followers: stats.followersCount,
        interests: movieInterests.slice(0, 2).map(item => ({ title: item.movie.title, date: item.movie.release_date, poster: item.movie.poster })),
    }), [user?.username, user?.displayName, user?.bio, user?.verificationBadge, avatarSrc, displayPostCount.value, displayPostCount.isLowerBound, stats.watchedCount, stats.followersCount, movieInterests]);

    if (!user) return (
        <div className="flex min-h-dvh items-center justify-center bg-background text-foreground">
            <div className="flex flex-col items-center gap-4">
                {profileError ? <>
                    <p>Profile could not be loaded.</p>
                    <Button onClick={() => setDataVersion(value => value + 1)}>Retry</Button>
                    <Button variant="ghost" onClick={() => navigate('/home')}>Go to Home</Button>
                </> : <>
                    <div className="h-12 w-12 animate-pulse rounded-2xl bg-gradient-to-br from-purple-500/25 to-cyan-400/25 motion-reduce:animate-none" />
                    <span className="section-eyebrow">Loading profile</span>
                </>}
            </div>
        </div>
    );

    const sections = [
        { label: 'Activity', icon: Rows3, key: 'activity' as const, count: undefined },
        { label: 'Watched', icon: CircleCheckBig, key: 'watched' as const, count: stats.watchedCount ?? undefined },
        { label: 'Watchlist', icon: Bookmark, key: 'watchlist' as const, count: stats.watchlistCount ?? undefined },
        { label: 'Predictions', icon: Lock, key: 'predictions' as const, count: undefined },
    ];

    const statsList = [
        {
            label: 'Posts',
            value: displayPostCount.value,
            isLowerBound: displayPostCount.isLowerBound,
            isLoading: displayPostCount.value === null && statsLoadStatus === 'loading',
            key: 'activity' as const,
        },
        {
            label: 'Watched',
            value: stats.watchedCount,
            isLowerBound: false,
            isLoading: stats.watchedCount === null && statsLoadStatus === 'loading',
            key: 'watched' as const,
        },
    ];

    // Home's successful write event is immediate. Firestore may still return a
    // cached pre-Undo snapshot, so reconcile that snapshot before rendering it.
    const ownActivity = Boolean(user && isOwnProfile && !isGuest && mockDb.currentUser?.id === user.id);
    const activityViewer = { userId: ownActivity ? user!.id : null, username: ownActivity ? user!.username : null };
    const displayedDialogs = Array.from(new Map([...legacyDialogs, ...dialogs].map(dialog => [dialog.id, dialog])).values());
    const displayedReviews = Array.from(new Map([...legacyReviews, ...reviews].map(review => [review.id, review])).values());
    const currentDialogs = ownActivity
        ? reconcileRepostActivity(displayedDialogs, getRepostActivityUpdates(user!.id, 'dialogs'), activityViewer)
        : displayedDialogs;
    const currentReviews = ownActivity
        ? reconcileRepostActivity(displayedReviews, getRepostActivityUpdates(user!.id, 'reviews'), activityViewer)
        : displayedReviews;
    const visibleDialogs = currentDialogs.filter(post => !isViewerOwnedRepost(post, activityViewer)
        || !pendingRepostUndos.has(`${user!.id}:dialogs:${post.originalId ?? post.id}`));
    const visibleReviews = currentReviews.filter(post => !isViewerOwnedRepost(post, activityViewer)
        || !pendingRepostUndos.has(`${user!.id}:reviews:${post.originalId ?? post.id}`));
    const activityItems: Array<
        | { type: 'dialog'; id: string; createdAt: string; payload: Dialog }
        | { type: 'review'; id: string; createdAt: string; payload: Review }
    > = [
        ...visibleDialogs
            .map((dialog) => ({ type: 'dialog' as const, id: dialog.id, createdAt: dialog.createdAt || '', payload: dialog })),
        ...visibleReviews
            .map((review) => ({ type: 'review' as const, id: review.id, createdAt: review.createdAt || '', payload: review })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const visibleActivity = isGuest
        ? activityItems.slice(0, GUEST_CONTENT_LIMIT)
        : activityItems.slice(0, visibleActivityCount);
    const activityIsLoading = dialogsLoadStatus === 'loading' || reviewsLoadStatus === 'loading';
    const hasConfirmedNoActivity = confirmedEmptyAfterDeletion || statsLoadStatus === 'ready'
        && displayPostCount.value === 0
        && dialogsLoadStatus === 'ready'
        && reviewsLoadStatus === 'ready';

    const handleSectionKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, sectionKey: typeof activeTab) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
        event.preventDefault();

        const currentIndex = sections.findIndex((section) => section.key === sectionKey);
        const nextIndex = event.key === 'Home'
            ? 0
            : event.key === 'End'
                ? sections.length - 1
                : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + sections.length) % sections.length;
        const nextSection = sections[nextIndex];
        setActiveTab(nextSection.key);
        requestAnimationFrame(() => document.getElementById(`profile-tab-${nextSection.key}`)?.focus());
    };

    return (
        <div className="min-h-dvh bg-background pb-36 text-foreground">
            {isGuest && (
                <header className="border-b border-border/70 bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
                    <nav aria-label="Public profile" className="mx-auto flex min-h-16 max-w-[46rem] items-center justify-between gap-3 px-4 sm:px-7">
                        <button
                            type="button"
                            aria-label="Go to Filmee home"
                            onClick={() => navigate('/')}
                            className="pressable flex min-h-11 items-center rounded-xl text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <Logo size="h-8" />
                        </button>
                        <div className="flex items-center gap-2">
                            <Button variant="ghost" className="min-h-11 px-3" onClick={() => navigate('/login')}>Sign in</Button>
                            <Button className="min-h-11 px-3" onClick={() => navigate('/signup')}>Join</Button>
                        </div>
                    </nav>
                </header>
            )}
            <div className={`mx-auto max-w-[46rem] space-y-0 px-5 sm:px-7 ${isGuest
                ? 'pt-4 sm:pt-6'
                : 'pt-[calc(env(safe-area-inset-top)+1rem)] sm:pt-[calc(env(safe-area-inset-top)+1.5rem)]'
                }`}>
                {/* Profile Header */}
                <motion.div
                    initial={false}
                    animate={{ opacity: 1, y: 0 }}
                    className="relative"
                >
                    <section aria-labelledby="profile-name" className="pb-6">
                        <div className="flex items-center gap-5 sm:gap-8">
                            <div className="shrink-0">
                                <div className="h-24 w-24 overflow-hidden rounded-full border border-border/70 bg-muted sm:h-28 sm:w-28">
                                    <ImageWithFallback
                                        src={avatarSrc}
                                        fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(user.username)}`}
                                        alt={user.displayName}
                                        className="h-full w-full object-cover"
                                    />
                                </div>
                                {isOwnProfile && <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} />}
                            </div>
                            <div className="ml-auto grid min-w-0 flex-1 grid-cols-2 gap-1 sm:max-w-xs sm:gap-4">
                                {statsList.map((stat) => (
                                    <button
                                        key={stat.key}
                                        type="button"
                                        onClick={() => setActiveTab(stat.key)}
                                        aria-busy={stat.isLoading}
                                        aria-label={`${stat.label}, ${stat.value === null
                                            ? stat.isLoading ? 'loading' : 'unavailable'
                                            : `${stat.value}${stat.isLowerBound ? ' or more' : ''}`}`}
                                        className="pressable group flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-2 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <span className={`text-2xl font-semibold leading-none tracking-tight text-foreground tabular-nums group-hover:text-primary sm:text-3xl ${stat.isLoading ? 'animate-pulse' : ''}`}>
                                            {stat.value === null ? <span aria-hidden="true">&mdash;</span> : <>{stat.value}{stat.isLowerBound ? '+' : ''}</>}
                                        </span>
                                        <span className="text-xs font-medium text-muted-foreground sm:text-sm">{stat.label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="mt-5">
                            <div className="flex min-w-0 items-center gap-2">
                                <h1 id="profile-name" className="min-w-0 break-words text-[26px] font-semibold leading-tight tracking-[-0.025em] text-foreground [font-family:inherit] [overflow-wrap:anywhere] sm:text-3xl">{user.displayName}</h1>
                                <VerificationBadge userId={user.id} username={user.username} size={20} />
                            </div>
                            <p className="mt-1 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">@{user.username}</p>
                            <p className="mt-3 max-w-xl whitespace-pre-line break-words text-[15px] leading-6 text-foreground/85 [overflow-wrap:anywhere]">{user.bio || 'No bio yet.'}</p>

                            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                                <button
                                    type="button"
                                    onClick={() => setIsFollowersModalOpen(true)}
                                    aria-busy={stats.followersCount === null && (statsLoadStatus === 'loading' || (!isGuest && followersLoadStatus === 'loading'))}
                                    aria-label={`Followers, ${stats.followersCount === null
                                        ? statsLoadStatus === 'loading' || (!isGuest && followersLoadStatus === 'loading') ? 'loading' : 'unavailable'
                                        : stats.followersCount}`}
                                    className="pressable -ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span><strong className="font-semibold text-foreground tabular-nums">{stats.followersCount ?? '—'}</strong> followers</span>
                                </button>
                                {(user.instagramUrl || user.twitterUrl) && (
                                    <details className="group relative">
                                        <summary className="pressable flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                                            <Link2 className="h-4 w-4" aria-hidden="true" />
                                            Links <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
                                        </summary>
                                        <div className="cinema-surface absolute left-0 z-40 mt-1.5 w-40 overflow-hidden rounded-xl p-1.5 shadow-xl">
                                            {user.instagramUrl && <a href={user.instagramUrl} target="_blank" rel="noopener noreferrer" className="pressable flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-foreground hover:bg-muted"><Instagram className="mr-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />Instagram</a>}
                                            {user.twitterUrl && <a href={user.twitterUrl} target="_blank" rel="noopener noreferrer" className="pressable flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-foreground hover:bg-muted"><TwitterXIcon className="mr-2.5 h-4 w-4 text-muted-foreground" />X</a>}
                                        </div>
                                    </details>
                                )}
                            </div>
                        </div>
                        {/* Primary action and compact overflow */}
                        <div className="mt-5 flex items-center gap-2.5">
                            {isOwnProfile && (
                                <Button variant="secondary" onClick={() => setIsSettingsOpen(true)} className="h-11 flex-1 gap-2 rounded-xl border border-border/60 text-sm font-semibold">
                                    <Pencil className="h-4 w-4" aria-hidden="true" />
                                    Edit profile
                                </Button>
                            )}

                            {isOwnProfile || mockDb.currentUser?.isAdmin || isModerator ? (
                                <ProfileActionsMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
                                            {isOwnProfile && (
                                                <>
                                                    <button type="button" role="menuitem" tabIndex={-1} onClick={() => { setIsMenuOpen(false); fileInputRef.current?.click(); }} className="pressable flex min-h-11 w-full items-center rounded-[10px] px-3.5 text-left text-sm font-semibold text-foreground hover:bg-muted focus-visible:bg-muted">
                                                        <Camera className="mr-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                                        Change photo
                                                    </button>
                                                    <button type="button" role="menuitem" tabIndex={-1} onClick={() => { setIsMenuOpen(false); void handleCopyProfileLink(); }} className="pressable flex min-h-11 w-full items-center rounded-[10px] px-3.5 text-left text-sm font-semibold text-foreground hover:bg-muted focus-visible:bg-muted">
                                                        <Link2 className="mr-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                                        Copy profile link
                                                    </button>
                                                    {mockDb.currentUser?.id === LEADERBOARD_APPROVER_ID && <button type="button" role="menuitem" tabIndex={-1} onClick={() => { setIsMenuOpen(false); navigate('/leaderboard/approval'); }} className="pressable flex min-h-11 w-full items-center rounded-[10px] px-3.5 text-left text-sm font-semibold text-foreground hover:bg-muted focus-visible:bg-muted"><ShieldCheck className="mr-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />Approval</button>}
                                                </>
                                            )}
                                            {isModerator && !isOwnProfile && (
                                                <button type="button" role="menuitem" tabIndex={-1} disabled={moderationPending} onClick={() => void handleModeration()} className="pressable flex min-h-11 w-full items-center rounded-[10px] px-3.5 text-left text-sm font-semibold text-foreground hover:bg-muted focus-visible:bg-muted disabled:opacity-50">
                                                    <Ban className="mr-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                                    {user.isSuspended ? 'Restore account' : 'Suspend account'}
                                                </button>
                                            )}
                                            {mockDb.currentUser?.isAdmin && !isOwnProfile && (
                                                <button type="button" role="menuitem" tabIndex={-1} onClick={async () => {
                                                    setIsMenuOpen(false);
                                                    const accepted = await showAppConfirm({ title: 'Sync user data?', message: 'This updates this user across all of their existing posts.', confirmLabel: 'Sync data' });
                                                    if (!accepted) return;
                                                    try {
                                                        await mockDb.syncUserData(user.id);
                                                        showAppToast('User data synced.', 'success');
                                                        setDataVersion(v => v + 1);
                                                    } catch (error) {
                                                        console.error('Sync failed', error);
                                                        showAppToast('User data could not be synced.', 'error');
                                                    }
                                                }} className="pressable flex min-h-11 w-full items-center rounded-[10px] px-3.5 text-left text-sm font-semibold text-foreground hover:bg-muted focus-visible:bg-muted">
                                                    <RefreshCw className="mr-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                                    Sync user data
                                                </button>
                                            )}
                                            {isOwnProfile && (
                                                <button type="button" role="menuitem" tabIndex={-1} onClick={() => { setIsMenuOpen(false); void handleLogout(); }} className="pressable flex min-h-11 w-full items-center rounded-[10px] px-3.5 text-left text-sm font-semibold text-foreground hover:bg-muted focus-visible:bg-muted">
                                                    <LogOut className="mr-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                                    Sign out
                                                </button>
                                            )}
                                </ProfileActionsMenu>
                            ) : null}

                            {isOwnProfile || isGuest ? null : (
                                <div className="flex min-w-0 flex-1 gap-2.5">
                                        {/* Cine Match Icon */}
                                        {cineMatchData && (
                                            <button
                                                type="button"
                                                onClick={() => setIsCineMatchModalOpen(true)}
                                                aria-label={cineMatchData.showLockIcon ? 'Open locked CineMatch details' : `Open CineMatch details, ${cineMatchData.score} percent`}
                                                className="pressable group flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
                                            >
                                                {cineMatchData.showLockIcon ? (
                                                    <Lock className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-foreground" aria-hidden="true" />
                                                ) : (
                                                    <span className="font-black text-primary">{cineMatchData.score}%</span>
                                                )}
                                                <span>CineMatch</span>
                                            </button>
                                        )}
                                        <div className="flex-1">
                                            <FollowButton
                                                isFollowing={isFollowing}
                                                onClick={handleFollow}
                                            />
                                        </div>
                                </div>
                            )}
                        </div>
                        <ProfileInterestRail
                            interests={movieInterests}
                            onOpenMovie={(movieId) => navigate(`/movie/${movieId}`)}
                        />
                    </section>
                </motion.div>

                {/* Section Tabs */}
                <motion.div
                    initial={false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 }}
                    className="relative"
                >
                    <div className="sticky top-0 z-30 border-y border-border/70 bg-background/95 backdrop-blur-xl">
                        <div className="grid grid-cols-4 gap-0" role="tablist" aria-label="Profile sections">
                            {sections.map((section) => {
                                const Icon = section.icon;
                                const isActive = activeTab === section.key;

                                return (
                                    <motion.button
                                        type="button"
                                        key={section.key}
                                        id={`profile-tab-${section.key}`}
                                        role="tab"
                                        aria-controls={`profile-panel-${section.key}`}
                                        aria-selected={isActive}
                                        tabIndex={isActive ? 0 : -1}
                                        onClick={() => setActiveTab(section.key)}
                                        onKeyDown={(event) => handleSectionKeyDown(event, section.key)}
                                        whileTap={{ scale: 0.95 }}
                                        aria-label={section.count === undefined ? section.label : `${section.label}, ${section.count}`}
                                        className={`pressable group relative min-h-14 px-1 py-3 transition-colors hover:bg-muted/25 sm:px-3 ${isActive ? 'text-foreground' : 'text-muted-foreground'}`}
                                    >
                                        {/* Active indicator */}
                                        {isActive && (
                                            <motion.div
                                                layoutId="activeSection"
                                                className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary"
                                                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                                            />
                                        )}

                                        <div className="relative flex flex-col items-center justify-center gap-1 sm:flex-row sm:gap-2">
                                            <span className="relative grid h-7 w-7 place-items-center transition-transform duration-150 group-hover:scale-105">
                                                <Icon className={`h-[18px] w-[18px] ${section.key === 'watchlist' && isActive ? 'fill-current text-foreground' : ''}`} strokeWidth={isActive ? 2.35 : 1.75} />
                                            </span>
                                            <span className={`text-[11px] font-medium transition-colors duration-150 sm:text-sm ${isActive ? 'text-foreground' : 'text-muted-foreground'
                                                }`}>
                                                {section.label}
                                            </span>
                                        </div>
                                    </motion.button>
                                );
                            })}
                        </div>
                    </div>
                </motion.div>

                {/* Content Area */}
                <motion.div
                    id={`profile-panel-${activeTab}`}
                    role="tabpanel"
                    aria-labelledby={`profile-tab-${activeTab}`}
                    tabIndex={0}
                    initial={false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3 }}
                    className="relative pt-4"
                >
                    {activeTab === 'activity' && (
                        <div>
                            {activityRepostError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{activityRepostError}</p>}
                            {activityItems.length > 0 && (dialogsLoadStatus === 'unavailable' || reviewsLoadStatus === 'unavailable') && (
                                <div role="status" className="mb-4 rounded-lg border border-border px-4 py-3 text-sm text-muted-foreground">
                                    <p>Some activity couldn't be loaded. Retry to load your reviews and Dialogs.</p>
                                    <Button variant="outline" size="sm" className="mt-2" onClick={() => setDataVersion(value => value + 1)}>Retry activity</Button>
                                </div>
                            )}
                            {activityItems.length === 0 ? (
                                <div className="border-b border-border/70 py-16 text-center">
                                    <Film className="mx-auto mb-3 h-10 w-10 text-muted-foreground/20" />
                                    <p className="font-semibold text-muted-foreground">
                                        {activityIsLoading
                                            ? 'Loading activity...'
                                            : hasConfirmedNoActivity ? 'No activity yet.' : 'Activity is unavailable right now.'}
                                    </p>
                                    <p className="mt-1 text-sm text-muted-foreground">
                                        {hasConfirmedNoActivity
                                            ? 'Reviews and Dialogs will appear together here.'
                                                : activityIsLoading
                                                    ? 'Your reviews and Dialogs will appear shortly.'
                                                : 'Reconnect to refresh reviews and Dialogs.'}
                                    </p>
                                    {!activityIsLoading && !hasConfirmedNoActivity && <Button variant="outline" className="mt-4" onClick={() => setDataVersion(value => value + 1)}>Retry activity</Button>}
                                </div>
                            ) : (
                                <>
                                {visibleActivity.map((item) => {
                                if (item.type === 'dialog') {
                                    const d = item.payload;
                                    return (
                                        <GlassFeedCard
                                            key={`dialog-${d.id}`}
                                            id={d.id}
                                            user={{
                                                id: getOriginalPostAuthorId(d),
                                                name: d.user,
                                                username: d.username || '',
                                                avatar: d.userAvatar || '',
                                            }}
                                            content={d.text}
                                            timestamp={formatRelativeTime(d.createdAt)}
                                            stats={{
                                                likes: d.likes || 0,
                                                retweets: d.reposts || 0,
                                                comments: d.comments || 0
                                            }}
                                            image={d.imageUrl}
                                            videoUrl={d.videoUrl}
                                            videoStartTime={d.videoStartTime}
                                            videoEndTime={d.videoEndTime}
                                            movieTags={d.movieTags}
                                            isLiked={!isGuest && d.likedBy?.includes(mockDb.currentUser?.id || '')}
                                            isRetweeted={!isGuest && d.repostedBy?.includes(mockDb.currentUser?.id || '')}
                                            isRetweet={d.isRetweet}
                                            retweetedBy={d.retweetedByUsername}
                                            isPrediction={d.isPrediction}
                                            predictionMovie={d.predictionMovie}
                                            onLike={isGuest ? undefined : async () => {
                                                await mockDb.toggleDialogLike(d.id);
                                            }}
                                            onRetweet={isGuest ? undefined : async (shouldRepost) => {
                                                await updateActivityRepost('dialogs', d, shouldRepost,
                                                    () => mockDb.toggleDialogRepost(d.id, shouldRepost));
                                            }}
                                            onComment={isGuest ? undefined : () => setConversationTarget(conversationTargetFromDialog(d))}
                                            onUserClick={() => navigate(profilePath(getOriginalPostAuthorId(d), d.username))}
                                            onClick={isGuest ? undefined : () => setTweetDetailData(d)}
                                            onEdit={isOwnProfile && !isGuest && !d.isRetweet && !d.isPrediction ? () => {
                                                setDialogToEdit(d);
                                                setIsComposeOpen(true);
                                            } : undefined}
                                            onDelete={(isOwnProfile || isModerator) && !isGuest && !d.isRetweet ? () => handleDeleteDialog(d.id) : undefined}
                                        />
                                    );
                                }

                                const r = item.payload;
                                return (
                                    <GlassFeedCard
                                        key={`review-${r.id}`}
                                        id={r.id}
                                        user={{
                                            id: getOriginalPostAuthorId(r),
                                            name: r.userDisplayName,
                                            username: r.userUsername,
                                            avatar: r.userAvatar || '',
                                        }}
                                        content={r.text}
                                        timestamp={formatRelativeTime(r.createdAt)}
                                        stats={{
                                            likes: r.likes || 0,
                                            retweets: r.reposts || 0,
                                            comments: r.comments || 0,
                                        }}
                                        movie={{
                                            title: r.movieTitle,
                                            year: r.movieYear,
                                            rating: r.rating,
                                            ratingMode: r.ratingMode,
                                            poster: r.moviePoster,
                                            backdrop: r.movieBackdrop,
                                        }}
                                        shareReview={r}
                                        isLiked={!isGuest && r.likedBy?.includes(mockDb.currentUser?.id || '')}
                                        isRetweeted={!isGuest && r.repostedBy?.includes(mockDb.currentUser?.id || '')}
                                        isRetweet={Boolean(r.isRetweet)}
                                        retweetedBy={r.retweetedByUsername || r.retweetedBy}
                                        isSpoiler={r.isSpoiler}
                                        onLike={isGuest ? undefined : async () => await mockDb.toggleReviewLike(getCanonicalReviewId(r))}
                                        onRetweet={isGuest ? undefined : async (shouldRepost) => await updateActivityRepost('reviews', r, shouldRepost,
                                            () => mockDb.toggleReviewRepost(getCanonicalReviewId(r), shouldRepost))}
                                        onComment={isGuest ? undefined : () => setConversationTarget(conversationTargetFromReview({ ...r, id: getCanonicalReviewId(r) }))}
                                        onUserClick={() => navigate(profilePath(getOriginalPostAuthorId(r), r.userUsername))}
                                        movieDetailPath={`/${r.mediaType || 'movie'}/${r.movieId}`}
                                        onMovieClick={() => openReviewTitle(navigate, r)}
                                        onClick={() => openReviewPage(r)}
                                        onEdit={isOwnProfile && !isGuest && !r.isRetweet ? () => navigate('/review', { state: { reviewToEdit: r } }) : undefined}
                                        onDelete={(isOwnProfile || isModerator) && !isGuest && !r.isRetweet ? () => {
                                            const generation = profileRouteGenerationRef.current;
                                            setConfirmationModal({
                                                isOpen: true,
                                                title: "Delete Review",
                                                message: "This review will be permanently removed from feeds and profile activity.",
                                                isDestructive: true,
                                                action: async () => {
                                                    const key = `review:${r.id}`;
                                                    if (deletingActivityRef.current.has(key)) return;
                                                    deletingActivityRef.current.add(key);
                                                    try {
                                                        await mockDb.deleteReview(r.id);
                                                        if (viewer) {
                                                            homeFeedStore.removePost(viewer.id, 'review', r.id);
                                                            homeFeedStore.confirmPostDeletion(viewer.id, 'review', r.id);
                                                        }
                                                        if (generation !== profileRouteGenerationRef.current) return;
                                                        setHasConfirmedActivityDeletion(true);
                                                        setReviews(previous => previous.filter(post => post.id !== r.id && post.originalId !== r.id));
                                                    } catch (error) {
                                                        console.error('Failed to delete review', error);
                                                        showAppToast('We could not delete that review.', 'error');
                                                    } finally {
                                                        deletingActivityRef.current.delete(key);
                                                    }
                                                }
                                            });
                                        } : undefined}
                                    />
                                );
                                })}
                                {!isGuest && visibleActivityCount < activityItems.length && (
                                    <ActivityFeedLoader
                                        key={viewKey}
                                        progressKey={`${visibleActivityCount}:${activityItems.length}`}
                                        onLoadMore={() => setVisibleActivityCount((count) => Math.min(count + ACTIVITY_BATCH_SIZE, activityItems.length))}
                                    />
                                )}
                                </>
                            )}
                        </div>
                    )}

                    {(activeTab === 'watched' || activeTab === 'watchlist') && (
                        <div className="grid grid-cols-2 gap-x-3.5 gap-y-5 sm:grid-cols-3 sm:gap-x-5 md:grid-cols-4">
                            {(isGuest ? movies.slice(0, GUEST_CONTENT_LIMIT) : movies).map(m => (
                                <motion.button
                                    type="button"
                                    key={m.id}
                                    aria-label={`Open ${m.movie.title}`}
                                    data-detail-path={`/${m.movie.media_type === 'tv' ? 'tv' : 'movie'}/${m.movie.id}`}
                                    initial={false}
                                    animate={{ opacity: 1, scale: 1 }}
                                    data-poster-pressable
                                    className="pressable poster-depth group relative aspect-[2/3] cursor-pointer overflow-hidden rounded-xl border border-border/70 bg-card"
                                    onClick={() => {
                                        const isTv = m.movie.media_type === 'tv' || (m.movie.first_air_date && !m.movie.release_date);
                                        openTitle(navigate, { ...m.movie, media_type: isTv ? 'tv' : 'movie' });
                                    }}
                                >
                                    <img src={m.movie.poster} alt={m.movie.title} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
                                    {activeTab === 'watched' && m.rating && (
                                        <div className="absolute top-2 right-2 bg-black/60 backdrop-blur-md text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold border border-white/10">
                                            {m.rating}
                                        </div>
                                    )}
                                    <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/90 via-black/10 to-transparent p-3 opacity-100 transition-opacity duration-300 sm:opacity-0 sm:group-hover:opacity-100">
                                        <span className="text-white text-xs font-medium line-clamp-2">{m.movie.title}</span>
                                    </div>
                                </motion.button>
                            ))}
                            {movies.length === 0 && moviesLoadStatus === 'loading' && (
                                <div className="col-span-full grid grid-cols-2 gap-4" role="status" aria-label="Loading your movie library">
                                    {[0, 1, 2, 3].map(index => <div key={index} className="aspect-[2/3] animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />)}
                                </div>
                            )}
                            {moviesLoadStatus === 'unavailable' && (
                                <div className="cinema-card col-span-full py-10 text-center">
                                    <p className="text-muted-foreground">Your movies could not be loaded.</p>
                                    <Button variant="outline" className="mt-4" onClick={() => setDataVersion(value => value + 1)}>Retry</Button>
                                </div>
                            )}
                            {movies.length === 0 && moviesLoadStatus === 'ready' && (
                                <div className="cinema-card col-span-full py-14 text-center">
                                    {activeTab === 'watched' ? <Check className="w-12 h-12 text-muted-foreground/20 mx-auto mb-3" /> : <Bookmark className="w-12 h-12 text-muted-foreground/20 mx-auto mb-3" />}
                                    <p className="text-muted-foreground">No movies found.</p>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'predictions' && (
                        <div className="space-y-4">
                            {isOwnProfile && !isGuest && <Link to="/box-office/predict/mine" className="flex min-h-11 items-center justify-between rounded-xl border border-border bg-card p-4 text-sm font-semibold text-primary">My box-office predictions <span aria-hidden="true">→</span></Link>}
                            {isGuest ? (
                                <div className="rounded-xl border border-border bg-card">
                                    <SignupCTA variant="locked" message="Sign up to see predictions" />
                                </div>
                            ) : predictions.length === 0 ? (
                                <div className="cinema-card py-14 text-center">
                                    <Lock className="w-12 h-12 text-muted-foreground/20 mx-auto mb-3" />
                                    <p className="text-muted-foreground">No predictions yet.</p>
                                    <p className="text-muted-foreground text-sm mt-1">Lock in your movie predictions before they release!</p>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {predictions.map(prediction => {
                                        const isLocked = prediction.status === 'locked';

                                        return (
                                            <motion.div
                                                key={prediction.id}
                                                initial={false}
                                                animate={{ opacity: 1, y: 0 }}
                                                className="group relative overflow-hidden rounded-[14px] border border-border/80 bg-card transition-colors duration-200 hover:border-primary/20"
                                            >
                                                <div className="relative p-4 sm:p-5">
                                                    <div className="mb-4 flex items-center justify-between gap-2">
                                                        <span className="text-xs font-medium text-muted-foreground">{formatRelativeTime(prediction.createdAt)}</span>

                                                        <div className="flex items-center gap-2 shrink-0">
                                                            {/* Status Badge */}
                                                            <div className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shadow-sm border ${isLocked
                                                                ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                                                                : prediction.outcome === 'correct'
                                                                    ? 'bg-green-500/10 text-green-500 border-green-500/20'
                                                                    : prediction.outcome === 'incorrect'
                                                                        ? 'bg-red-500/10 text-red-500 border-red-500/20'
                                                                        : 'bg-primary/10 text-primary border-primary/20'
                                                                }`}>
                                                                {isLocked ? <Lock className="w-3 h-3" /> : null}
                                                                {isLocked ? 'Locked' : prediction.outcome ? (prediction.outcome === 'correct' ? 'Correct' : 'Wrong') : 'Revealed'}
                                                            </div>

                                                            {/* Delete Option */}
                                                            {!isLocked && isOwnProfile && (
                                                                <div className="ml-1">
                                                                    <Dropdown
                                                                        onDelete={() => handleDeletePrediction(prediction.id)}
                                                                    />
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Content Area */}
                                                    <div className="relative">
                                                        {/* Prediction Text */}
                                                        <div className="relative mb-3">
                                                            {/* Quote Bar */}
                                                            <div className={`absolute -left-3 top-0 bottom-0 w-0.5 rounded-full ${isLocked ? 'bg-amber-500/50' : 'bg-white/20'}`} />

                                                            <div className={`text-foreground/90 leading-relaxed text-[15px] italic ${isLocked ? 'blur-md select-none opacity-50' : ''}`}>
                                                                "{prediction.predictionText}"
                                                            </div>

                                                            {/* Locked Overlay */}
                                                            {isLocked && (
                                                                <div className="absolute inset-0 z-10 flex items-center justify-center">
                                                                    <div className="bg-black/20 backdrop-blur-md px-4 py-2 rounded-full border border-white/10 flex items-center gap-2">
                                                                        <Lock className="w-3.5 h-3.5 text-amber-500" />
                                                                        <span className="text-white/80 text-xs font-semibold">Prediction Sealed Until Watched</span>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {/* Movie Context */}
                                                        {prediction.movieTitle && (
                                                            <div className="flex items-center gap-3 mt-4 pt-3 border-t border-white/5">
                                                                {prediction.moviePoster ? (
                                                                    <img
                                                                        src={prediction.moviePoster}
                                                                        alt={prediction.movieTitle}
                                                                        className="w-8 h-12 rounded object-cover border border-white/10 shadow-sm"
                                                                    />
                                                                ) : (
                                                                    <div className="w-8 h-12 bg-muted rounded border border-white/10 flex items-center justify-center">
                                                                        <Film className="w-4 h-4 text-muted-foreground" />
                                                                    </div>
                                                                )}
                                                                <div>
                                                                    <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide mb-0.5">Prediction for</p>
                                                                    <p className="text-foreground font-bold text-sm leading-none">{prediction.movieTitle}</p>
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Actions */}
                                                    {!isLocked && !prediction.linkedDialogId && (
                                                        <div className="mt-4 flex justify-end">
                                                            <Button
                                                                onClick={async () => {
                                                                    try {
                                                                        await mockDb.createDialogFromPrediction(prediction);
                                                                        // Refresh predictions
                                                                        mockDb.getUserPredictions(user!.id).then(setPredictions);
                                                                    } catch (err) {
                                                                        console.error('Failed to post prediction:', err);
                                                                    }
                                                                }}
                                                                variant="ghost"
                                                                size="sm"
                                                                className="h-8 border border-primary/20 bg-primary/10 text-xs text-primary hover:bg-primary/15"
                                                            >
                                                                Post to Feed
                                                            </Button>
                                                        </div>
                                                    )}

                                                    {/* Posted Indicator */}
                                                    {!isLocked && prediction.linkedDialogId && (
                                                        <div className="mt-4 flex justify-end">
                                                            <div className="text-[10px] text-green-500/70 font-medium flex items-center gap-1 bg-green-500/5 px-2 py-1 rounded-full border border-green-500/10">
                                                                <Check className="w-3 h-3" /> Shared to feed
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            </motion.div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </motion.div>
            </div>



            <TweetDetail
                isOpen={!!tweetDetailData}
                onClose={() => setTweetDetailData(null)}
                tweet={tweetDetailData}
                onCommentCountChange={(contentId, delta) => updateCommentCount('dialog', contentId, delta)}
            />
            <ConversationComposer
                isOpen={!!conversationTarget}
                target={conversationTarget}
                onClose={() => setConversationTarget(null)}
                onOptimisticCountChange={(delta, target) => updateCommentCount(target.contentType, target.contentId, delta)}
            />
            {user && (
                <ProfileSettingsModal
                    isOpen={isSettingsOpen}
                    onClose={() => setIsSettingsOpen(false)}
                    user={user}
                    onSave={handleSaveSettings}
                    onDeleteAccount={handleDeleteAccount}
                    onShareProfile={() => setIsProfileShareOpen(true)}
                />
            )}
            {user && <ProfileShareSheet isOpen={isProfileShareOpen} onClose={() => setIsProfileShareOpen(false)} data={profileCard}/>}

            <CineMatchModals
                isOpen={isCineMatchModalOpen}
                onClose={() => setIsCineMatchModalOpen(false)}
                data={cineMatchData}
                userAName={mockDb.currentUser?.displayName || "You"}
                userBName={user?.displayName || "User"}
            />
            <ComposeDialog
                isOpen={isComposeOpen}
                onClose={() => {
                    setIsComposeOpen(false);
                    setDialogToEdit(null);
                }}
                onSubmit={handleComposeSubmit}
                onReviewPosted={() => setDataVersion(version => version + 1)}
                dialogToEdit={dialogToEdit}
            />

            <ConfirmationModal
                isOpen={confirmationModal.isOpen}
                onClose={() => setConfirmationModal(prev => ({ ...prev, isOpen: false }))}
                onConfirm={confirmationModal.action}
                title={confirmationModal.title}
                message={confirmationModal.message}
                isDestructive={confirmationModal.isDestructive}
            />

            {selectedImage && (
                <ImageCropperModal
                    isOpen={isCropperOpen}
                    onClose={() => {
                        setIsCropperOpen(false);
                        setSelectedImage(null);
                    }}
                    imageSrc={selectedImage}
                    onCropComplete={handleCropSave}
                />
            )}

            <Modal
                isOpen={isFollowersModalOpen}
                onClose={() => setIsFollowersModalOpen(false)}
                ariaLabel="Followers"
                className="max-w-md"
            >
                        <ModalContent className="max-h-[min(42rem,80dvh)] w-full max-w-md rounded-2xl bg-card">
                            <div className="p-4 border-b border-border flex items-center justify-between">
                                <h2 className="text-lg font-bold text-foreground">Followers</h2>
                                <button
                                    type="button"
                                    aria-label="Close followers"
                                    onClick={() => setIsFollowersModalOpen(false)}
                                    className="pressable grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-muted"
                                >
                                    <span className="text-muted-foreground text-xl">&times;</span>
                                </button>
                            </div>
                            <div className="max-h-[calc(min(42rem,80dvh)-4.75rem)] overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
                                {isGuest ? (
                                    <div className="p-4">
                                        <SignupCTA variant="locked" message="Sign up to see followers" />
                                    </div>
                                ) : followersLoadStatus === 'loading' ? (
                                    <div className="py-12 text-center" role="status">
                                        <div className="mx-auto mb-3 h-10 w-10 animate-pulse rounded-full bg-muted" />
                                        <p className="text-muted-foreground">Loading followers...</p>
                                    </div>
                                ) : followers.length === 0 ? (
                                    <div className="text-center py-12">
                                        <Users className="w-12 h-12 text-muted-foreground/20 mx-auto mb-3" />
                                        <p className="text-muted-foreground">
                                            {followersLoadStatus === 'ready'
                                                ? 'No followers yet.'
                                                : 'Follower details are unavailable right now.'}
                                        </p>
                                    </div>
                                ) : (
                                    <>
                                        {followersLoadStatus === 'partial' && (
                                            <p className="border-b border-border bg-muted/35 px-4 py-3 text-xs text-muted-foreground" role="status">
                                                Showing the followers currently available. The full list will refresh when possible.
                                            </p>
                                        )}
                                        <div className="divide-y divide-border">
                                            {followers.map(follower => (
                                                <button
                                                    type="button"
                                                    key={follower.id}
                                                    className="pressable flex min-h-14 w-full items-center gap-3 p-4 text-left transition-colors hover:bg-muted/50"
                                                    onClick={() => {
                                                        setIsFollowersModalOpen(false);
                                                        navigate(profilePath(follower.id, follower.username));
                                                    }}
                                                >
                                                    <ImageWithFallback
                                                        src={follower.profileImageUrl}
                                                        fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(follower.username)}`}
                                                        alt={follower.displayName}
                                                        className="w-10 h-10 rounded-full object-cover border border-border"
                                                    />
                                                    <div>
                                                        <div className="font-bold text-foreground">{follower.displayName}</div>
                                                        <div className="text-sm text-muted-foreground">@{follower.username}</div>
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>
                        </ModalContent>
            </Modal>
        </div>
    );
}
