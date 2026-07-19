import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from "react";
import { ConfirmationModal } from "../components/ConfirmationModal";
import { useNavigate, useParams } from "react-router-dom";
import { Check, Bookmark, Settings, LogOut, Camera, Trash2, Users, RefreshCw, Lock, Instagram, Film } from "lucide-react";
import { Button, Modal, ModalContent } from "../components/ui";
import { mockDb } from "../mockDb";
import { User, Dialog, UserMovie, Review, Prediction, ConversationContentType, ConversationTarget } from "../types";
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
import { ComposeDialog } from "../components/ComposeDialog";
import { FollowButton } from "../components/FollowButton";
import { ImageCropperModal } from "../components/ImageCropperModal";
import { getCanonicalReviewId, getReviewPath } from "../utils/reviewLinks";
import { GlassFeedCard } from "../components/GlassFeedCard";
import { TwitterXIcon } from "../components/SocialLinksModal";
import { SignupCTA } from "../components/SignupCTA";
import { ImageWithFallback } from "../components/ImageWithFallback";
import { Logo } from "../components/Logo";
import { getBadgeTier } from "../utils/badgeUtils";
import { getUserFacingError } from "../utils/userFacingError";
import { showAppConfirm, showAppToast } from "../components/NetworkProvider";
import {
    countUniqueMovieIds,
    EMPTY_PROFILE_STATS,
    mergeProfileStats,
    ProfileStats,
    resolveDisplayPostCount,
} from "../utils/profileStats";

// Guest mode content limit
const GUEST_CONTENT_LIMIT = 5;
const ACTIVITY_BATCH_SIZE = 20;
const PROFILE_STATS_RETRY_DELAYS_MS = [2_000, 5_000, 15_000] as const;
type ProfileLoadStatus = 'loading' | 'ready' | 'partial' | 'unavailable';
type IsCurrentProfileRequest = () => boolean;



export default function ProfilePage() {
    const [user, setUser] = useState<User | null>(null);
    const [isOwnProfile, setIsOwnProfile] = useState(true);
    const [isGuest, setIsGuest] = useState(false);
    const [activeTab, setActiveTab] = useState<"activity" | "watched" | "watchlist" | "predictions">("activity");
    const [dialogs, setDialogs] = useState<Dialog[]>([]);
    const [reviews, setReviews] = useState<Review[]>([]);
    const [visibleActivityCount, setVisibleActivityCount] = useState(ACTIVITY_BATCH_SIZE);
    const [movies, setMovies] = useState<UserMovie[]>([]);
    const [stats, setStats] = useState<ProfileStats>(() => ({ ...EMPTY_PROFILE_STATS }));
    const [badgeEligibleCount, setBadgeEligibleCount] = useState(0);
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
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const [dataVersion, setDataVersion] = useState(0);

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

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsMenuOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, []);

    // Compatibility Score State
    // Cine Match State
    const [cineMatchData, setCineMatchData] = useState<CineMatchResult | null>(null);
    const [isCineMatchModalOpen, setIsCineMatchModalOpen] = useState(false);

    const navigate = useNavigate();
    const { username } = useParams<{ username: string }>();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const profileRouteGenerationRef = useRef(0);
    const profileLoadGenerationRef = useRef(0);

    useLayoutEffect(() => {
        // Profile routes reuse this component. Invalidate every outstanding lookup and
        // subscription callback before clearing state for the next profile identity.
        profileRouteGenerationRef.current += 1;
        profileLoadGenerationRef.current += 1;
        setUser(null);
        setStats({ ...EMPTY_PROFILE_STATS });
        setDialogs([]);
        setReviews([]);
        setFollowers([]);
        setMovies([]);
        setPredictions([]);
        setBadgeEligibleCount(0);
        setIsFollowing(false);
        setCineMatchData(null);
        setTweetDetailData(null);
        setIsFollowersModalOpen(false);
        setStatsLoadStatus('loading');
        setDialogsLoadStatus('loading');
        setReviewsLoadStatus('loading');
        setFollowersLoadStatus('loading');
    }, [username]);

    const loadProfile = useCallback(async (isCurrent: IsCurrentProfileRequest) => {
        const currentUser = await mockDb.getMe();
        if (!isCurrent()) return;

        const loadProfileData = async (profileUser: User) => {
            // Publish each independent result as soon as it settles. In
            // particular, a slow badge or activity query must not hold back
            // already-resolved watched/watchlist/follower aggregates.
            const dialogsRequest = mockDb.getUserDialogs(profileUser.id, profileUser.username).then(
                (value) => {
                    setDialogs(previous => isCurrent() ? value : previous);
                    setDialogsLoadStatus(previous => isCurrent() ? 'ready' : previous);
                },
                (reason) => {
                    console.warn('Profile dialogs are unavailable:', reason);
                    setDialogsLoadStatus(previous => isCurrent() ? 'unavailable' : previous);
                },
            );
            const statsRequest = mockDb.getUserStats(profileUser.username, profileUser.id).then(
                (value) => {
                    setStats(previous => isCurrent() ? mergeProfileStats(previous, value) : previous);
                    setStatsLoadStatus(previous => isCurrent()
                        ? value.isPartial ? 'partial' : 'ready'
                        : previous);
                },
                (reason) => {
                    console.warn('Profile statistics are unavailable:', reason);
                    setStatsLoadStatus(previous => isCurrent() ? 'unavailable' : previous);
                },
            );
            const badgeRequest = mockDb.getBadgeEligibleReviewCount(profileUser.username).then(
                (value) => {
                    setBadgeEligibleCount(previous => isCurrent() ? value : previous);
                },
                (reason) => {
                    console.warn('Profile badge count is unavailable:', reason);
                },
            );

            await Promise.all([dialogsRequest, statsRequest, badgeRequest]);
        };

        // Guest mode: allow viewing public profiles without login
        if (!currentUser) {
            if (username) {
                // Guest viewing a public profile
                const profileUser = await mockDb.getUserByUsername(username);
                if (!isCurrent()) return;
                if (!profileUser) {
                    navigate('/');
                    return;
                }
                setIsGuest(previous => isCurrent() ? true : previous);
                setUser(previous => isCurrent() ? profileUser : previous);
                setIsOwnProfile(previous => isCurrent() ? false : previous);

                // Fetch public data without making the whole profile depend on one request.
                await loadProfileData(profileUser);
                if (!isCurrent()) return;

                if (activeTab === 'watched' || activeTab === 'watchlist') {
                    try {
                        const m = await mockDb.getUserMoviesByUserId(profileUser.id, activeTab);
                        setMovies(previous => isCurrent() ? m : previous);
                        const visibleMovieCount = countUniqueMovieIds(m);
                        if (visibleMovieCount > 0) {
                            const countKey = activeTab === 'watched' ? 'watchedCount' : 'watchlistCount';
                            setStats(previous => isCurrent()
                                ? { ...previous, [countKey]: Math.max(previous[countKey] ?? 0, visibleMovieCount) }
                                : previous);
                        }
                    } catch (error) {
                        console.warn(`Profile ${activeTab} is unavailable:`, error);
                    }
                }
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

        if (username) {
            profileUser = await mockDb.getUserByUsername(username);
            if (!isCurrent()) return;
            if (!profileUser) {
                showAppToast(`We could not find @${username}.`, 'error');
                navigate('/home');
                return;
            }
            isOwn = currentUser.username.toLowerCase() === username.toLowerCase();
        } else {
            profileUser = currentUser;
            isOwn = true;
        }

        setUser(previous => isCurrent() ? profileUser : previous);
        setIsOwnProfile(previous => isCurrent() ? isOwn : previous);

        await loadProfileData(profileUser);
        if (!isCurrent()) return;

        if (activeTab === 'watched' || activeTab === 'watchlist') {
            try {
                const m = await mockDb.getUserMoviesByUserId(profileUser.id, activeTab);
                setMovies(previous => isCurrent() ? m : previous);
                const visibleMovieCount = countUniqueMovieIds(m);
                if (visibleMovieCount > 0) {
                    const countKey = activeTab === 'watched' ? 'watchedCount' : 'watchlistCount';
                    setStats(previous => isCurrent()
                        ? { ...previous, [countKey]: Math.max(previous[countKey] ?? 0, visibleMovieCount) }
                        : previous);
                }
            } catch (error) {
                console.warn(`Profile ${activeTab} is unavailable:`, error);
            }
        }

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

    }, [activeTab, navigate, username]);

    useEffect(() => {
        const routeGeneration = profileRouteGenerationRef.current;
        const loadGeneration = ++profileLoadGenerationRef.current;
        let active = true;
        const isCurrent = () => active
            && routeGeneration === profileRouteGenerationRef.current
            && loadGeneration === profileLoadGenerationRef.current;

        void loadProfile(isCurrent);
        return () => {
            active = false;
        };
    }, [loadProfile, dataVersion]);

    useEffect(() => {
        setVisibleActivityCount(ACTIVITY_BATCH_SIZE);
    }, [user?.id]);

    useEffect(() => {
        if (!user || statsLoadStatus === 'loading' || statsLoadStatus === 'ready') return;

        const routeGeneration = profileRouteGenerationRef.current;
        let active = true;
        let refreshInFlight = false;
        let retryIndex = 0;
        let retryTimer: number | null = null;
        const isCurrent = () => active && routeGeneration === profileRouteGenerationRef.current;

        const scheduleRetry = () => {
            if (!isCurrent() || retryTimer !== null || retryIndex >= PROFILE_STATS_RETRY_DELAYS_MS.length) return;
            const delay = PROFILE_STATS_RETRY_DELAYS_MS[retryIndex++];
            retryTimer = window.setTimeout(() => {
                retryTimer = null;
                void refreshStats();
            }, delay);
        };

        const refreshStats = async () => {
            if (!isCurrent() || refreshInFlight) return;
            refreshInFlight = true;
            let shouldRetry = true;

            try {
                const refreshed = await mockDb.getUserStats(user.username, user.id);
                if (!isCurrent()) return;
                setStats(previous => isCurrent() ? mergeProfileStats(previous, refreshed) : previous);
                setStatsLoadStatus(previous => isCurrent()
                    ? refreshed.isPartial ? 'partial' : 'ready'
                    : previous);
                shouldRetry = refreshed.isPartial;
            } catch (error) {
                if (isCurrent()) console.warn('Profile statistics retry is unavailable:', error);
            } finally {
                refreshInFlight = false;
                if (shouldRetry && isCurrent()) scheduleRetry();
            }
        };

        const handleOnline = () => {
            if (!isCurrent()) return;
            if (retryTimer !== null) {
                window.clearTimeout(retryTimer);
                retryTimer = null;
            }
            retryIndex = 0;
            void refreshStats();
        };

        window.addEventListener('online', handleOnline);
        scheduleRetry();

        return () => {
            active = false;
            if (retryTimer !== null) window.clearTimeout(retryTimer);
            window.removeEventListener('online', handleOnline);
        };
    }, [statsLoadStatus, user]);

    useEffect(() => {
        if (activeTab === 'activity' && user) {
            const routeGeneration = profileRouteGenerationRef.current;
            let active = true;
            const isCurrent = () => active && routeGeneration === profileRouteGenerationRef.current;
            setReviewsLoadStatus('loading');
            const unsub = mockDb.subscribeToUserReviews(user.id, (r) => {
                if (!isCurrent()) return;
                setReviews(previous => isCurrent() ? r : previous);
                const originalReviews = r.filter(review => !review.isRetweet);
                const visibleOriginalReviewCount = originalReviews.length;
                const visibleReviewedMovieCount = countUniqueMovieIds(originalReviews);
                if (visibleOriginalReviewCount > 0 || visibleReviewedMovieCount > 0) {
                    setStats(previous => isCurrent()
                        ? {
                            ...previous,
                            reviewsCount: Math.max(previous.reviewsCount ?? 0, visibleOriginalReviewCount),
                            watchedCount: Math.max(previous.watchedCount ?? 0, visibleReviewedMovieCount),
                        }
                        : previous);
                }
                setReviewsLoadStatus(previous => isCurrent() ? 'ready' : previous);
            }, () => {
                setReviewsLoadStatus(previous => isCurrent() ? 'unavailable' : previous);
            });
            return () => {
                active = false;
                unsub();
            };
        }
    }, [activeTab, user]);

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
    }, [isGuest, user]);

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
    }, [activeTab, user, dataVersion]);

    const handleLogout = async () => {
        await mockDb.logout();
        navigate('/');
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
        if (!user) return;
        try {
            // Create a File object from the Blob
            const file = new File([blob], "profile.jpg", { type: "image/jpeg" });

            // Keep one avatar object per account. Timestamped filenames leave
            // every previous crop in Storage and eventually exhaust its quota.
            const downloadUrl = await mockDb.uploadImage(file, `profile_images/${user.id}.jpg`);
            // The object URL remains stable after an overwrite, so version the
            // displayed URL to make clients fetch the newly saved crop.
            const profileImageUrl = `${downloadUrl}${downloadUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;

            // Update User Profile
            await mockDb.updateUser(user.id, { profileImageUrl });

            setUser(prev => prev ? ({ ...prev, profileImageUrl }) : null);
            setDataVersion(v => v + 1);
            setIsCropperOpen(false);
            setSelectedImage(null);
        } catch (err: any) {
            console.error("Failed to update profile picture", err);
            showAppToast(getUserFacingError(err, 'We could not update your profile picture. Please try again.'), 'error');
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

    const handleDeleteAccountClick = () => {
        setIsMenuOpen(false);
        setConfirmationModal({
            isOpen: true,
            title: "Delete Account",
            message: "Are you sure you want to delete your account? This action cannot be undone and all your data will be lost.",
            isDestructive: true,
            action: async () => {
                try {
                    await handleDeleteAccount();
                } catch (e: any) {
                    if (e.code === 'auth/requires-recent-login') {
                        showAppToast('For security, sign in again before deleting your account.', 'error');
                    } else {
                        console.error('Failed to delete account', e);
                        showAppToast('We could not delete your account. Please try again.', 'error');
                    }
                }
            }
        });
    };

    const handleDeleteAccount = async () => {
        await mockDb.deleteAccount();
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
        setConfirmationModal({
            isOpen: true,
            title: "Delete Post",
            message: "Are you sure you want to delete this post?",
            isDestructive: true,
            action: async () => {
                await mockDb.deleteDialog(id);
                setDataVersion(v => v + 1);
            }
        });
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

    if (!user) return (
        <div className="flex min-h-dvh items-center justify-center bg-background text-foreground">
            <div className="flex flex-col items-center gap-4">
                <div className="h-12 w-12 animate-pulse rounded-2xl bg-gradient-to-br from-purple-500/25 to-cyan-400/25" />
                <span className="section-eyebrow">Loading profile</span>
            </div>
        </div>
    );

    const visibleOriginalActivityCount = dialogs.filter(dialog => !dialog.isRetweet).length
        + reviews.filter(review => !review.isRetweet).length;
    const displayPostCount = resolveDisplayPostCount(stats, visibleOriginalActivityCount);

    const sections = [
        { label: 'Activity', icon: Film, key: 'activity' as const, count: undefined },
        { label: 'Watched', icon: Check, key: 'watched' as const, count: stats.watchedCount ?? undefined },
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
            label: 'Followers',
            value: stats.followersCount,
            isLowerBound: false,
            isLoading: stats.followersCount === null
                && (statsLoadStatus === 'loading' || (!isGuest && followersLoadStatus === 'loading')),
            key: 'followers' as const,
            isClickableOnly: true,
        },
    ];

    const activityItems: Array<
        | { type: 'dialog'; id: string; createdAt: string; payload: Dialog }
        | { type: 'review'; id: string; createdAt: string; payload: Review }
    > = [
        ...dialogs.map((dialog) => ({ type: 'dialog' as const, id: dialog.id, createdAt: dialog.createdAt || '', payload: dialog })),
        ...reviews.map((review) => ({ type: 'review' as const, id: review.id, createdAt: review.createdAt || '', payload: review })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const visibleActivity = isGuest
        ? activityItems.slice(0, GUEST_CONTENT_LIMIT)
        : activityItems.slice(0, visibleActivityCount);
    const activityIsLoading = dialogsLoadStatus === 'loading' || reviewsLoadStatus === 'loading';
    const hasConfirmedNoActivity = statsLoadStatus === 'ready'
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
            <div className={`mx-auto max-w-[46rem] space-y-5 px-4 sm:px-7 ${isGuest
                ? 'pt-4 sm:pt-6'
                : 'pt-[calc(env(safe-area-inset-top)+1rem)] sm:pt-[calc(env(safe-area-inset-top)+1.5rem)]'
                }`}>
                {/* Profile Header */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="relative"
                >
                    <div className="relative border-b border-border/80 pb-6 pt-1">
                        {/* Top row: Avatar and Settings */}
                        <div className="relative mb-5 flex items-start justify-between">
                            {/* Avatar */}
                            <div className="relative">
                                <div className="relative h-20 w-20 overflow-hidden rounded-full border-2 border-background bg-muted shadow-[0_0_0_1px_hsl(var(--border))] sm:h-24 sm:w-24">
                                    <ImageWithFallback
                                        src={user.profileImageUrl}
                                        fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(user.username)}`}
                                        alt={user.displayName}
                                        className="h-full w-full object-cover"
                                    />
                                </div>
                                {isOwnProfile && (
                                    <>
                                        <button
                                            type="button"
                                            aria-label="Change profile photo"
                                            onClick={() => fileInputRef.current?.click()}
                                            className="pressable absolute -bottom-1 -right-1 grid h-11 w-11 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                        >
                                            <Camera className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                        <input
                                            type="file"
                                            ref={fileInputRef}
                                            className="hidden"
                                            accept="image/*"
                                            onChange={handleFileChange}
                                        />
                                    </>
                                )}
                            </div>

                            {/* Settings button & Follow Button */}
                            <div className="flex flex-col items-end gap-3">
                                <div className="flex items-center gap-3">


                                    {isOwnProfile && (
                                        <div className="relative" ref={menuRef}>
                                            <motion.button
                                                whileHover={{ scale: 1.05 }}
                                                whileTap={{ scale: 0.95 }}
                                                onClick={() => setIsMenuOpen(!isMenuOpen)}
                                                aria-label="Open profile settings menu"
                                                aria-expanded={isMenuOpen}
                                                className="icon-button pressable border-border bg-surface"
                                            >
                                                <Settings className="w-5 h-5 text-muted-foreground" />
                                            </motion.button>

                                            {isMenuOpen && (
                                                <div className="cinema-surface absolute right-0 z-50 mt-2 w-52 overflow-hidden rounded-2xl p-1.5 shadow-2xl">
                                                    <button
                                                        onClick={() => {
                                                            setIsMenuOpen(false);
                                                            setIsSettingsOpen(true);
                                                        }}
                                                        className="pressable flex min-h-11 w-full items-center rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-foreground hover:bg-muted"
                                                    >
                                                        <Settings className="w-4 h-4 mr-2" />
                                                        Edit Profile
                                                    </button>
                                                    <button
                                                        onClick={() => {
                                                            setIsMenuOpen(false);
                                                            handleLogout();
                                                        }}
                                                        className="pressable flex min-h-11 w-full items-center rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-foreground hover:bg-muted"
                                                    >
                                                        <LogOut className="w-4 h-4 mr-2" />
                                                        Sign Out
                                                    </button>
                                                    <button
                                                        onClick={handleDeleteAccountClick}
                                                        className="pressable flex min-h-11 w-full items-center rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-red-400 hover:bg-red-500/10"
                                                    >
                                                        <Trash2 className="w-4 h-4 mr-2" />
                                                        Delete Account
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>




                                {isOwnProfile || isGuest ? null : (
                                    <div className="flex flex-col gap-2">
                                        <div className="flex gap-2 w-full">
                                            {/* Cine Match Icon */}
                                            {cineMatchData && (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsCineMatchModalOpen(true)}
                                                    aria-label={cineMatchData.showLockIcon ? 'Open locked CineMatch details' : `Open CineMatch details, ${cineMatchData.score} percent`}
                                                    className="pressable group flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-xs font-extrabold text-foreground hover:bg-muted"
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
                                        {mockDb.currentUser?.isAdmin && (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                className="w-full text-xs h-8 border-yellow-500/50 text-yellow-500 hover:bg-yellow-500/10"
                                                onClick={async () => {
                                                    const accepted = await showAppConfirm({
                                                        title: 'Sync user data?',
                                                        message: 'This updates this user across all of their existing posts.',
                                                        confirmLabel: 'Sync data',
                                                    });
                                                    if (accepted) {
                                                        try {
                                                            await mockDb.syncUserData(user.id);
                                                            showAppToast('User data synced.', 'success');
                                                            setDataVersion(v => v + 1);
                                                        } catch (e: any) {
                                                            console.error('Sync failed', e);
                                                            showAppToast('User data could not be synced.', 'error');
                                                        }
                                                    }
                                                }}
                                            >
                                                <RefreshCw className="w-3 h-3 mr-1" />
                                                Sync Data
                                            </Button>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* User Info */}
                        <div className="relative mb-5">
                            <div className="mb-1 flex items-start justify-between gap-3">
                                <div className="flex min-w-0 items-start gap-2">
                                    <h1 className="min-w-0 break-words text-xl font-black tracking-[-0.035em] text-foreground [overflow-wrap:anywhere] min-[360px]:text-2xl sm:text-3xl">{user.displayName}</h1>
                                    <VerificationBadge reviewCount={badgeEligibleCount} type={user.verificationBadge} size={20} />
                                </div>

                                {/* Social Links Icons */}
                                {(user.instagramUrl || user.twitterUrl) && (
                                    <div className="flex shrink-0 items-center gap-1">
                                        {user.instagramUrl && (
                                            <a
                                                href={user.instagramUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                aria-label="Open Instagram profile"
                                                className="pressable grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            >
                                                <Instagram className="h-4 w-4" aria-hidden="true" />
                                            </a>
                                        )}
                                        {user.twitterUrl && (
                                            <a
                                                href={user.twitterUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                aria-label="Open X profile"
                                                className="pressable grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            >
                                                <TwitterXIcon className="h-4 w-4" />
                                            </a>
                                        )}
                                    </div>
                                )}
                            </div>
                            <p className="mb-2 text-sm font-semibold text-muted-foreground">@{user.username}</p>
                            <p className="max-w-xl text-[15px] leading-6 text-foreground/80">{user.bio || 'No bio yet.'}</p>
                        </div>

                        {/* Stats */}
                        <div className="grid max-w-sm grid-cols-2 gap-1 border-t border-border/70 pt-4">
                            {statsList.map((stat) => (
                                <button
                                    key={stat.key}
                                    type="button"
                                    onClick={() => {
                                        if (stat.isClickableOnly) {
                                            // Followers stat opens modal instead of switching tab
                                            setIsFollowersModalOpen(true);
                                        } else {
                                            setActiveTab(stat.key as typeof activeTab);
                                        }
                                    }}
                                    aria-busy={stat.isLoading}
                                    aria-label={`${stat.label}, ${stat.value === null
                                        ? stat.isLoading ? 'loading' : 'unavailable'
                                        : `${stat.value}${stat.isLowerBound ? ' or more' : ''}`}`}
                                    className="pressable group min-h-14 rounded-xl px-1 py-2 text-center hover:bg-muted/50"
                                >
                                    <div className={`mb-0.5 text-lg font-black tracking-tight text-foreground transition-colors duration-150 group-hover:text-primary sm:text-xl ${stat.isLoading ? 'animate-pulse' : ''}`}>
                                        {stat.value === null ? (
                                            <span aria-hidden="true">&mdash;</span>
                                        ) : (
                                            <>{stat.value}{stat.isLowerBound ? '+' : ''}</>
                                        )}
                                    </div>
                                    <div className="text-muted-foreground text-xs group-hover:text-foreground transition-colors duration-300">
                                        {stat.label}
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                </motion.div>

                {/* Section Tabs */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 }}
                    className="relative"
                >
                    <div className="relative border-b border-border/80">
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
                                        className="pressable relative min-h-14 px-1 py-2.5 sm:px-3"
                                    >
                                        {/* Active indicator */}
                                        {isActive && (
                                            <motion.div
                                                layoutId="activeSection"
                                                className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary"
                                                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                                            />
                                        )}

                                        <div className="relative flex flex-col items-center justify-center gap-1.5">
                                            <span className="relative grid h-6 w-7 place-items-center">
                                                <Icon className={`h-[18px] w-[18px] transition-colors duration-300 ${isActive ? 'text-primary' : 'text-muted-foreground'
                                                    }`} />
                                                {section.count !== undefined && (
                                                    <span
                                                        className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-background bg-primary px-1 text-[8px] font-black leading-none text-primary-foreground shadow-sm tabular-nums"
                                                        aria-hidden="true"
                                                    >
                                                        {section.count > 99 ? '99+' : section.count}
                                                    </span>
                                                )}
                                            </span>
                                            <span className={`text-[10px] font-extrabold tracking-tight transition-colors duration-300 sm:text-xs ${isActive ? 'text-foreground' : 'text-muted-foreground'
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
                    key={activeTab}
                    id={`profile-panel-${activeTab}`}
                    role="tabpanel"
                    aria-labelledby={`profile-tab-${activeTab}`}
                    tabIndex={0}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3 }}
                    className="relative"
                >
                    {activeTab === 'activity' && (
                        <div>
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
                                                name: d.user,
                                                username: d.username || '',
                                                avatar: d.userAvatar || '',
                                                verificationBadge: d.userVerificationBadge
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
                                                setDataVersion(v => v + 1);
                                            }}
                                            onRetweet={isGuest ? undefined : async (shouldRepost) => {
                                                await mockDb.toggleDialogRepost(d.id, shouldRepost);
                                                setDataVersion(v => v + 1);
                                            }}
                                            onComment={isGuest ? undefined : () => setConversationTarget(conversationTargetFromDialog(d))}
                                            onUserClick={() => navigate(`/profile/${d.username}`)}
                                            onClick={isGuest ? undefined : () => setTweetDetailData(d)}
                                            onEdit={isOwnProfile && !isGuest && !d.isRetweet && !d.isPrediction ? () => {
                                                setDialogToEdit(d);
                                                setIsComposeOpen(true);
                                            } : undefined}
                                            onDelete={isOwnProfile && !isGuest && !d.isRetweet ? () => handleDeleteDialog(d.id) : undefined}
                                        />
                                    );
                                }

                                const r = item.payload;
                                const automaticTier = getBadgeTier(badgeEligibleCount);
                                const automaticBadge = automaticTier === 'beginner'
                                    ? 'bronze'
                                    : automaticTier === 'movie-buff'
                                        ? 'silver'
                                        : automaticTier === 'seasoned'
                                            ? 'gold'
                                            : undefined;
                                const reviewBadge = r.userVerificationBadge === 'blue'
                                    ? 'blue'
                                    : (automaticBadge || r.userVerificationBadge || undefined);
                                return (
                                    <GlassFeedCard
                                        key={`review-${r.id}`}
                                        id={r.id}
                                        user={{
                                            name: r.userDisplayName,
                                            username: r.userUsername,
                                            avatar: r.userAvatar || '',
                                            verificationBadge: reviewBadge,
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
                                            poster: r.moviePoster,
                                            backdrop: r.movieBackdrop,
                                        }}
                                        isLiked={!isGuest && r.likedBy?.includes(mockDb.currentUser?.id || '')}
                                        isRetweeted={!isGuest && r.repostedBy?.includes(mockDb.currentUser?.id || '')}
                                        isRetweet={Boolean(r.isRetweet)}
                                        retweetedBy={r.retweetedByUsername || r.retweetedBy}
                                        isSpoiler={r.isSpoiler}
                                        onLike={isGuest ? undefined : async () => await mockDb.toggleReviewLike(getCanonicalReviewId(r))}
                                        onRetweet={isGuest ? undefined : async (shouldRepost) => await mockDb.toggleReviewRepost(getCanonicalReviewId(r), shouldRepost)}
                                        onComment={isGuest ? undefined : () => setConversationTarget(conversationTargetFromReview({ ...r, id: getCanonicalReviewId(r) }))}
                                        onUserClick={() => navigate(`/profile/${r.userUsername}`)}
                                        onMovieClick={() => navigate(`/${r.mediaType || 'movie'}/${r.movieId}`)}
                                        onClick={() => navigate(getReviewPath(r))}
                                        onEdit={isOwnProfile && !isGuest && !r.isRetweet ? () => navigate('/review', { state: { reviewToEdit: r } }) : undefined}
                                        onDelete={isOwnProfile && !isGuest && !r.isRetweet ? () => {
                                            setConfirmationModal({
                                                isOpen: true,
                                                title: "Delete Review",
                                                message: "Are you sure you want to delete this review?",
                                                isDestructive: true,
                                                action: async () => {
                                                    try {
                                                        await mockDb.deleteReview(r.id);
                                                        setDataVersion(v => v + 1);
                                                    } catch (error) {
                                                        console.error('Failed to delete review', error);
                                                        showAppToast('We could not delete that review.', 'error');
                                                    }
                                                }
                                            });
                                        } : undefined}
                                    />
                                );
                                })}
                                {!isGuest && visibleActivityCount < activityItems.length && (
                                    <div className="flex justify-center border-b border-border/70 py-5">
                                        <Button
                                            variant="outline"
                                            className="min-h-11 rounded-xl px-5"
                                            onClick={() => setVisibleActivityCount((count) => Math.min(count + ACTIVITY_BATCH_SIZE, activityItems.length))}
                                        >
                                            Load more activity
                                        </Button>
                                    </div>
                                )}
                                </>
                            )}
                        </div>
                    )}

                    {(activeTab === 'watched' || activeTab === 'watchlist') && (
                        <div className="grid grid-cols-3 md:grid-cols-4 gap-4">
                            {(isGuest ? movies.slice(0, GUEST_CONTENT_LIMIT) : movies).map(m => (
                                <motion.button
                                    type="button"
                                    key={m.id}
                                    aria-label={`Open ${m.movie.title}`}
                                    initial={{ opacity: 0, scale: 0.9 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    className="pressable poster-depth group relative aspect-[2/3] cursor-pointer overflow-hidden rounded-2xl border border-border bg-card"
                                    onClick={() => {
                                        const isTv = m.movie.media_type === 'tv' || (m.movie.first_air_date && !m.movie.release_date);
                                        navigate(`/${isTv ? 'tv' : 'movie'}/${m.movie.id}`);
                                    }}
                                >
                                    <img src={m.movie.poster} alt={m.movie.title} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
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
                            {movies.length === 0 && (
                                <div className="cinema-card col-span-full py-14 text-center">
                                    {activeTab === 'watched' ? <Check className="w-12 h-12 text-muted-foreground/20 mx-auto mb-3" /> : <Bookmark className="w-12 h-12 text-muted-foreground/20 mx-auto mb-3" />}
                                    <p className="text-muted-foreground">No movies found.</p>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'predictions' && (
                        <div className="space-y-4">
                            {isGuest ? (
                                <div className="bg-card rounded-3xl border border-border">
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
                                                initial={{ opacity: 0, y: 10 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                className="relative group"
                                            >
                                                {/* Glass Card Background */}
                                                <div className="absolute inset-0 bg-card/40 backdrop-blur-xl border border-white/10 rounded-3xl transition-colors duration-300 group-hover:bg-card/60" />

                                                <div className="relative p-5">
                                                    {/* Header: User & Status */}
                                                    <div className="flex items-center justify-between mb-4 gap-2">
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <div className="relative shrink-0">
                                                                <ImageWithFallback
                                                                    src={user?.profileImageUrl}
                                                                    fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(user?.username || user?.displayName || 'filmee')}`}
                                                                    alt={user?.displayName}
                                                                    className={`w-10 h-10 rounded-full object-cover border-2 ${isLocked ? 'border-amber-500/50' : 'border-white/10'}`}
                                                                />
                                                            </div>
                                                            <div className="flex flex-col min-w-0">
                                                                <div className="flex items-center gap-2">
                                                                    <span className="font-bold text-foreground text-[15px] truncate">{user?.displayName}</span>
                                                                    <span className="text-muted-foreground text-sm truncate hidden sm:inline">@{user?.username}</span>
                                                                </div>
                                                                <span className="text-muted-foreground text-xs">
                                                                    {formatRelativeTime(prediction.createdAt)}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-2 shrink-0">
                                                            {/* Status Badge */}
                                                            <div className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shadow-sm border ${isLocked
                                                                ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                                                                : prediction.outcome === 'correct'
                                                                    ? 'bg-green-500/10 text-green-500 border-green-500/20'
                                                                    : prediction.outcome === 'incorrect'
                                                                        ? 'bg-red-500/10 text-red-500 border-red-500/20'
                                                                        : 'bg-blue-500/10 text-blue-500 border-blue-500/20'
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
                                                    <div className="pl-1 relative">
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
                                                                className="text-xs h-8 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 hover:text-blue-300 border border-blue-500/20"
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
                />
            )}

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
                                                        navigate(`/profile/${follower.username}`);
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
