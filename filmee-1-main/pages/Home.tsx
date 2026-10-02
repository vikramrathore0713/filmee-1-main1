import React, { useState, useEffect, useMemo, useCallback } from "react";
import { homeFeedStore } from "../utils/homeFeedStore";
import { useNavigate, useLocation } from "react-router-dom";
import { AlertCircle, RefreshCw, CalendarDays, Projector } from "lucide-react";
import { Button, getDocumentScrollPosition, isDocumentScrollLocked } from "../components/ui";
import { AppHeader } from "../components/AppHeader";
import type { CarouselMovie } from "../components/LiquidCarousel";
import { HomeFeedPost, type HomeFeedAction } from "../components/HomeFeedPost";
import { ActivityFeedLoader } from "../components/ActivityFeedLoader";
import { HomeNowStage } from "../components/HomeNowStage";
import { FeedSkeleton } from "../components/FeedSkeleton";
import { ComposeDialog } from "../components/ComposeDialog";
import { ReviewDialog } from "../components/ReviewDialog";
import { TweetDetail } from "../components/TweetDetail";
import {
  ConversationComposer,
  conversationTargetFromDialog,
  conversationTargetFromReview,
} from "../components/ConversationComposer";
import { UpcomingReleasesDialog } from "../components/UpcomingReleasesDialog";
import { ConfirmationModal } from "../components/ConfirmationModal";
import { HomeTour } from "../components/HomeTour";
import { PwaInstallPromotion } from "../components/PwaProvider";
import { mockDb } from "../mockDb";
import { useAuth } from "../components/AuthProvider";
import { fetchTMDB } from "../services/tmdbService";
import { fetchTrendingMovies, readTrendingMoviesCache } from "../services/trendingMovieService";
import { mergeContextualTitleResults, searchTitlesWithPersonContext } from "../services/contextualTitleSearch";
import { ConversationContentType, ConversationTarget, Dialog, FeedItem, Review, User } from "../types";
import { formatRelativeTime } from "../utils/dateUtils";
import {
  anchorViewerRepostCopies,
  applyFeedDiversity,
  dedupeCanonicalFeedItems,
  isViewerOwnedRepost,
  type FeedViewerIdentity,
} from "../utils/feedDiversityUtils";
import { getCanonicalReviewId, getReviewPath } from "../utils/reviewLinks";
import { shouldShowHomeTour } from "../utils/homeTour";

const FEED_BATCH_SIZE = 20;

const mergeFeedSource = <T extends { id: string; createdAt: string }>(current: T[], incoming: T[]): T[] => {
  const byId = new Map(current.map((item) => [item.id, item]));
  incoming.forEach((item) => byId.set(item.id, item));
  return Array.from(byId.values()).sort((a, b) => (
    b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
  ));
};

const updateVisibleFeedSource = <T extends { id: string; createdAt: string }>(
  current: T[],
  liveWindow: T[],
  paged: T[],
): T[] => {
  const liveById = new Map(liveWindow.map((item) => [item.id, item]));
  return mergeFeedSource(current.map((item) => liveById.get(item.id) || item), paged);
};

const buildHomeFeed = (
  dialogs: Dialog[],
  reviews: Review[],
  viewer: FeedViewerIdentity = {},
): FeedItem[] => {
  const anchoredDialogs = anchorViewerRepostCopies(dialogs, viewer);
  const anchoredReviews = anchorViewerRepostCopies(reviews, viewer);
  const dialogItems: FeedItem[] = anchoredDialogs.map((payload) => ({ type: 'dialog', id: payload.id, payload }));
  const reviewItems: FeedItem[] = anchoredReviews.map((payload) => ({ type: 'review_real', id: payload.id, payload }));
  const sorted = [...dialogItems, ...reviewItems].sort((a, b) => (
    String(b.payload.createdAt || '').localeCompare(String(a.payload.createdAt || ''))
  ));
  return applyFeedDiversity(dedupeCanonicalFeedItems(sorted), 2);
};

export default function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const feedViewer = useMemo<FeedViewerIdentity>(() => ({
    userId: user?.id,
    username: user?.username,
  }), [user?.id, user?.username]);

  // Initialize from cache if available
  const cachedNavigation = homeFeedStore.getNavigationSnapshot(user?.id);
  const cachedData = cachedNavigation ?? homeFeedStore.getFeed();
  const hasCachedData = homeFeedStore.hasCachedData();

  const [feed, setFeed] = useState<FeedItem[]>(cachedData.feed);
  const [visibleFeedCount, setVisibleFeedCount] = useState(cachedNavigation?.visibleFeedCount ?? FEED_BATCH_SIZE);
  const [trending, setTrending] = useState<CarouselMovie[]>(() => readTrendingMoviesCache() ?? []);
  const [trendingLoading, setTrendingLoading] = useState(() => !readTrendingMoviesCache());
  const [trendingError, setTrendingError] = useState(false);
  const [loading, setLoading] = useState(!hasCachedData);
  const [error, setError] = useState(false);
  const [feedRetryKey, setFeedRetryKey] = useState(0);
  const [feedUserId, setFeedUserId] = useState<string | null>(null);
  const [hasMoreDialogs, setHasMoreDialogs] = useState(cachedNavigation?.hasMoreDialogs ?? false);
  const [hasMoreReviews, setHasMoreReviews] = useState(cachedNavigation?.hasMoreReviews ?? false);
  const [newPostCount, setNewPostCount] = useState(0);
  const [cachedSavedAt, setCachedSavedAt] = useState<number | null>(cachedData.savedAt);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);
  const [canPersistFeed, setCanPersistFeed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [userSearchResults, setUserSearchResults] = useState<User[]>([]);
  const [celebritySearchResults, setCelebritySearchResults] = useState<any[]>([]);
  const [homeTourState, setHomeTourState] = useState<{ userId: string; eligible: boolean; open: boolean } | null>(null);
  // Decide during rendering as well as the visit effect so a newly signed-in
  // account never receives an install overlay before its introduction.
  const currentHomeTour = homeTourState?.userId === user?.id ? homeTourState : user ? {
    userId: user.id,
    eligible: shouldShowHomeTour(user.lastHomeOpenedAt),
    open: shouldShowHomeTour(user.lastHomeOpenedAt),
  } : null;
  const homeTourDecisionRef = React.useRef<string | null>(null);

  // Composer and post detail state
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [dialogToEdit, setDialogToEdit] = useState<Dialog | null>(null);

  // New state for TweetDetail
  const [selectedTweet, setSelectedTweet] = useState<Dialog | null>(null);
  const [isTweetDetailOpen, setIsTweetDetailOpen] = useState(false);

  // New state for Review Editing
  const [reviewToEdit, setReviewToEdit] = useState<Review | null>(null);
  const [isReviewEditOpen, setIsReviewEditOpen] = useState(false);

  // New state for Upcoming Releases
  const [isUpcomingOpen, setIsUpcomingOpen] = useState(false);
  const [conversationTarget, setConversationTarget] = useState<ConversationTarget | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    action: () => Promise<void>;
  }>({ isOpen: false, title: '', message: '', action: async () => undefined });

  const [userReviewCounts, setUserReviewCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!user || homeTourDecisionRef.current === user.id) return;

    homeTourDecisionRef.current = user.id;
    const eligible = shouldShowHomeTour(user.lastHomeOpenedAt);
    setHomeTourState({ userId: user.id, eligible, open: eligible });

    // Check eligibility first so a member returning after six months receives
    // the refresher once, then record this home visit for future returns.
    void mockDb.updateUser(user.id, { lastHomeOpenedAt: new Date().toISOString() })
      .catch((tourError) => console.warn('Could not record home visit', tourError));
  }, [user]);

  // Feed Management - initialize from cache if available
  const [realDialogs, setRealDialogs] = useState<Dialog[]>(cachedData.dialogs);
  const [realReviews, setRealReviews] = useState<Review[]>(cachedData.reviews);
  const pagedDialogsRef = React.useRef<Dialog[]>(cachedNavigation?.pagedDialogs ?? []);
  const pagedReviewsRef = React.useRef<Review[]>(cachedNavigation?.pagedReviews ?? []);
  const liveDialogsRef = React.useRef<Dialog[]>([]);
  const liveReviewsRef = React.useRef<Review[]>([]);
  const pendingDialogsRef = React.useRef<Dialog[]>([]);
  const pendingReviewsRef = React.useRef<Review[]>([]);
  const acceptedDialogsRef = React.useRef(false);
  const acceptedReviewsRef = React.useRef(false);
  const isNearTopRef = React.useRef(true);
  const hydratedCacheRef = React.useRef(false);
  const lastRevalidationAtRef = React.useRef(0);
  const feedRequestGenerationRef = React.useRef(0);
  useEffect(() => {
    feedRequestGenerationRef.current += 1;
    return () => { feedRequestGenerationRef.current += 1; };
  }, [feedUserId]);
  const visibleAuthorUsernames = useMemo(() => Array.from(new Set(feed
    .slice(0, visibleFeedCount)
    .map((item) => item.type === 'dialog'
      ? (item.payload as Dialog).username
      : (item.payload as Review).userUsername)
    .filter((username): username is string => Boolean(username)))), [feed, visibleFeedCount]);
  const visibleAuthorKey = visibleAuthorUsernames.join('\u0000');

  const trendingWithReviews = useMemo(() => {
    const reviewsByMovie = new Map<string, Review[]>();

    realReviews.forEach((review) => {
      if (review.isRetweet) return;

      const movieId = String(review.movieId);
      const movieReviews = reviewsByMovie.get(movieId);
      if (movieReviews) movieReviews.push(review);
      else reviewsByMovie.set(movieId, [review]);
    });

    return trending.map((movie) => {
      const movieReviews = reviewsByMovie.get(String(movie.id));
      if (!movieReviews?.length) return movie;

      const reviewerAvatars = Array.from(new Set(
        movieReviews.map((review) => (
          review.userAvatar
          || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(review.userUsername || review.userId)}`
        )),
      )).slice(0, 3);

      return {
        ...movie,
        filmeeReviewCount: movieReviews.length,
        filmeeReviewerAvatars: reviewerAvatars,
      };
    });
  }, [realReviews, trending]);


  const location = useLocation();

  useEffect(() => {
    const checkAuth = async () => {
      const user = await mockDb.getMe();
      if (!user) navigate('/');
      else {
        setCanPersistFeed(false);
        acceptedDialogsRef.current = false;
        acceptedReviewsRef.current = false;
        liveDialogsRef.current = [];
        liveReviewsRef.current = [];
        pendingDialogsRef.current = [];
        pendingReviewsRef.current = [];
        pagedDialogsRef.current = [];
        pagedReviewsRef.current = [];
        setNewPostCount(0);
        const restored = await homeFeedStore.hydrate(user.id);
        homeFeedStore.setActiveUser(user.id);
        const navigation = homeFeedStore.getNavigationSnapshot(user.id);
        if (navigation) {
          pagedDialogsRef.current = navigation.pagedDialogs;
          pagedReviewsRef.current = navigation.pagedReviews;
          setVisibleFeedCount(navigation.visibleFeedCount);
          setHasMoreDialogs(navigation.hasMoreDialogs);
          setHasMoreReviews(navigation.hasMoreReviews);
        }
        hydratedCacheRef.current = Boolean(restored);
        if (restored) {
          setRealDialogs(restored.dialogs);
          setRealReviews(restored.reviews);
          setFeed(buildHomeFeed(restored.dialogs, restored.reviews, {
            userId: user.id,
            username: user.username,
          }));
          setCachedSavedAt(restored.savedAt);
          setLoading(false);
        } else {
          // `homeFeedStore` keeps a tiny in-memory mirror for fast remounts. If
          // this account has no valid record, clear the rendered mirror before
          // opening listeners so a rapid account switch cannot flash another
          // account's activity while the first network snapshot is pending.
          setRealDialogs([]);
          setRealReviews([]);
          setFeed([]);
          setCachedSavedAt(null);
          setLoading(true);
        }
        setFeedUserId(user.id);
        loadData();
      }
    };
    checkAuth();
  }, []);

  // Scroll persistence: save scroll position on scroll events (not just unmount)
  // This is necessary because the scroll position gets reset before unmount cleanup runs
  useEffect(() => {
    let lastScrollY = 0;
    let hasScrolledInSession = false;

    const handleScroll = () => {
      if (isDocumentScrollLocked()) return;
      lastScrollY = getDocumentScrollPosition();
      isNearTopRef.current = lastScrollY <= 240;
      hasScrolledInSession = true;
      // Save immediately on each scroll
      homeFeedStore.saveScrollPosition(lastScrollY);
    };

    // Add scroll listener
    window.addEventListener('scroll', handleScroll, { passive: true });

    // Cleanup: only save if user actually scrolled in this session
    return () => {
      window.removeEventListener('scroll', handleScroll);
      // Only save if user scrolled in this session, don't overwrite good values with 0
      if (hasScrolledInSession && lastScrollY > 0) {
        homeFeedStore.saveScrollPosition(lastScrollY);
      }
    };
  }, []);

  // Scroll persistence: save feed data whenever it changes
  useEffect(() => {
    if (feedUserId && canPersistFeed && !loading) {
      homeFeedStore.setActiveUser(feedUserId);
      homeFeedStore.saveFeed(feed, realDialogs, realReviews);
      setCachedSavedAt(Date.now());
    }
  }, [canPersistFeed, feed, feedUserId, loading, realDialogs, realReviews]);

  useEffect(() => {
    if (!feedUserId || loading || !canPersistFeed) return;
    homeFeedStore.saveNavigationSnapshot({
      userId: feedUserId,
      feed,
      dialogs: realDialogs,
      reviews: realReviews,
      savedAt: Date.now(),
      visibleFeedCount,
      pagedDialogs: pagedDialogsRef.current,
      pagedReviews: pagedReviewsRef.current,
      hasMoreDialogs,
      hasMoreReviews,
    });
  }, [canPersistFeed, feed, feedUserId, hasMoreDialogs, hasMoreReviews, loading, realDialogs, realReviews, visibleFeedCount]);

  useEffect(() => {
    setVisibleFeedCount((count) => Math.max(FEED_BATCH_SIZE, Math.min(count, Math.max(feed.length, FEED_BATCH_SIZE))));
  }, [feed.length]);

  // Listen for scroll-to-top events (when home button is tapped while on home)
  useEffect(() => {
    const unsubscribe = homeFeedStore.onScrollToTop(() => {
      // Scroll to top with smooth animation
      window.scrollTo({ top: 0, behavior: 'smooth' });

    });

    return unsubscribe;
  }, []);

  // Handle navigation from notifications
  useEffect(() => {
    const handleNotificationNavigation = async () => {
      const state = location.state as { openPostId?: string; openPostType?: 'dialog' | 'review' } | null;
      if (state?.openPostId) {
        // Clear state to prevent reopening on refresh
        window.history.replaceState({}, document.title);

        if (state.openPostType === 'dialog') {
          const dialog = await mockDb.getDialog(state.openPostId);
          if (dialog) {
            setSelectedTweet(dialog);
            setIsTweetDetailOpen(true);
          }
        } else if (state.openPostType === 'review') {
          navigate(`/review/${encodeURIComponent(state.openPostId)}`);
        } else {
          // Fallback: Try dialog first, then review
          const dialog = await mockDb.getDialog(state.openPostId);
          if (dialog) {
            setSelectedTweet(dialog);
            setIsTweetDetailOpen(true);
          } else {
            const review = await mockDb.getReview(state.openPostId);
            if (review) {
              navigate(getReviewPath(review));
            }
          }
        }
      }
    };

    handleNotificationNavigation();
  }, [location]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!feedUserId) return;
    lastRevalidationAtRef.current = navigator.onLine ? Date.now() : 0;

    const revalidate = (force = false) => {
      if (!navigator.onLine || document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (!force && now - lastRevalidationAtRef.current < 15_000) return;
      lastRevalidationAtRef.current = now;
      setError(false);
      setFeedRetryKey((key) => key + 1);
    };
    const handleRestored = () => revalidate(true);
    const handleFocus = () => revalidate(false);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') revalidate(false);
    };

    window.addEventListener('filmee:network-restored', handleRestored);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('filmee:network-restored', handleRestored);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [feedUserId]);

  const clearPendingPosts = () => {
    pendingDialogsRef.current = [];
    pendingReviewsRef.current = [];
    setNewPostCount(0);
  };

  const revealLatestPosts = (scrollToTop: boolean) => {
    if (acceptedDialogsRef.current) {
      setRealDialogs(mergeFeedSource(
        [...liveDialogsRef.current, ...pendingDialogsRef.current],
        pagedDialogsRef.current,
      ));
    }
    if (acceptedReviewsRef.current) {
      setRealReviews(mergeFeedSource(
        [...liveReviewsRef.current, ...pendingReviewsRef.current],
        pagedReviewsRef.current,
      ));
    }
    clearPendingPosts();
    if (scrollToTop) window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!feedUserId) return;

    // Track if we've received the first real data from subscriptions
    let hasReceivedDialogs = false;
    let hasReceivedReviews = false;
    let dialogsSettled = false;
    let reviewsSettled = false;
    let failedSources = 0;
    let active = true;

    const settleSource = (source: 'dialogs' | 'reviews', failed = false) => {
      if (source === 'dialogs') {
        if (dialogsSettled) return;
        dialogsSettled = true;
      } else {
        if (reviewsSettled) return;
        reviewsSettled = true;
      }

      if (failed) failedSources += 1;

      if (dialogsSettled && reviewsSettled) {
        setLoading(false);
        if (failedSources === 0 || (!hydratedCacheRef.current && failedSources < 2)) {
          setCanPersistFeed(true);
        }
        // Keep any cached feed usable if the network is temporarily unavailable.
        setError(failedSources === 2 && !homeFeedStore.hasCachedData());
      }
    };

    const unsub1 = mockDb.subscribeToDialogs((dialogs) => {
      if (!active) return;
      const firstNetworkSnapshot = !acceptedDialogsRef.current;
      const previousIds = new Set(liveDialogsRef.current.map((dialog) => dialog.id));
      const newDialogs = firstNetworkSnapshot ? [] : dialogs.filter((dialog) => (
        !previousIds.has(dialog.id) && !isViewerOwnedRepost(dialog, feedViewer)
      ));
      liveDialogsRef.current = dialogs;
      acceptedDialogsRef.current = true;

      if (firstNetworkSnapshot || isNearTopRef.current) {
        setRealDialogs(mergeFeedSource(dialogs, pagedDialogsRef.current));
        if (isNearTopRef.current && (pendingDialogsRef.current.length > 0 || pendingReviewsRef.current.length > 0)) {
          revealLatestPosts(false);
        }
      } else {
        const pendingIds = new Set(pendingDialogsRef.current.map((dialog) => dialog.id));
        const pendingUpdates = dialogs.filter((dialog) => pendingIds.has(dialog.id));
        pendingDialogsRef.current = mergeFeedSource(pendingDialogsRef.current, [...newDialogs, ...pendingUpdates]);
        setNewPostCount(pendingDialogsRef.current.length + pendingReviewsRef.current.length);
        setRealDialogs((current) => updateVisibleFeedSource(current, dialogs, pagedDialogsRef.current));
      }
      setHasMoreDialogs(dialogs.length === 30);
      hasReceivedDialogs = true;
      settleSource('dialogs');
    }, () => settleSource('dialogs', true));

    const unsub2 = mockDb.subscribeToReviews((reviews) => {
      if (!active) return;
      const firstNetworkSnapshot = !acceptedReviewsRef.current;
      const previousIds = new Set(liveReviewsRef.current.map((review) => review.id));
      const newReviews = firstNetworkSnapshot ? [] : reviews.filter((review) => (
        !previousIds.has(review.id) && !isViewerOwnedRepost(review, feedViewer)
      ));
      liveReviewsRef.current = reviews;
      acceptedReviewsRef.current = true;

      if (firstNetworkSnapshot || isNearTopRef.current) {
        setRealReviews(mergeFeedSource(reviews, pagedReviewsRef.current));
        if (isNearTopRef.current && (pendingDialogsRef.current.length > 0 || pendingReviewsRef.current.length > 0)) {
          revealLatestPosts(false);
        }
      } else {
        const pendingIds = new Set(pendingReviewsRef.current.map((review) => review.id));
        const pendingUpdates = reviews.filter((review) => pendingIds.has(review.id));
        pendingReviewsRef.current = mergeFeedSource(pendingReviewsRef.current, [...newReviews, ...pendingUpdates]);
        setNewPostCount(pendingDialogsRef.current.length + pendingReviewsRef.current.length);
        setRealReviews((current) => updateVisibleFeedSource(current, reviews, pagedReviewsRef.current));
      }
      setHasMoreReviews(reviews.length === 30);
      hasReceivedReviews = true;
      settleSource('reviews');
    }, () => settleSource('reviews', true));

    return () => { active = false; unsub1(); unsub2(); };
  }, [feedRetryKey, feedUserId, feedViewer]);

  useEffect(() => {
    const loadReviewCounts = async () => {
      // Keep initial Home within the 75-document budget: the two live feed
      // windows use 60 reads, leaving room for auth and at most 12 authors.
      const missingUsernames = visibleAuthorUsernames
        .filter((username) => !(username in userReviewCounts))
        .slice(0, 12);
      if (missingUsernames.length === 0) return;
      try {
        const counts = await mockDb.getBadgeEligibleReviewCounts(missingUsernames);
        setUserReviewCounts((current) => ({ ...current, ...counts }));
      } catch {
        // Stored badge values remain available while the batch lookup is offline.
      }
    };
    if (visibleAuthorUsernames.length > 0) {
      loadReviewCounts();
    }
  }, [visibleAuthorKey]);

  useEffect(() => {
    setFeed(buildHomeFeed(realDialogs, realReviews, feedViewer));
  }, [feedViewer, realDialogs, realReviews]);

  const loadMoreActivity = async () => {
    if (visibleFeedCount < feed.length) {
      setVisibleFeedCount((count) => Math.min(count + FEED_BATCH_SIZE, feed.length));
      return;
    }
    if (!hasMoreDialogs && !hasMoreReviews) return;

    const generation = feedRequestGenerationRef.current;
    try {
      const oldestDialog = hasMoreDialogs ? realDialogs.at(-1) : undefined;
      const oldestReview = hasMoreReviews ? realReviews.at(-1) : undefined;
      const result = await mockDb.getOlderFeedPage(
        oldestDialog ? { id: oldestDialog.id, createdAt: oldestDialog.createdAt } : null,
        oldestReview ? { id: oldestReview.id, createdAt: oldestReview.createdAt } : null,
      );
      if (generation !== feedRequestGenerationRef.current) return;

      pagedDialogsRef.current = mergeFeedSource(pagedDialogsRef.current, result.dialogs);
      pagedReviewsRef.current = mergeFeedSource(pagedReviewsRef.current, result.reviews);
      const nextDialogs = mergeFeedSource(realDialogs, result.dialogs);
      const nextReviews = mergeFeedSource(realReviews, result.reviews);
      const nextFeed = buildHomeFeed(nextDialogs, nextReviews, feedViewer);
      setRealDialogs(nextDialogs);
      setRealReviews(nextReviews);
      setFeed(nextFeed);
      setVisibleFeedCount((count) => Math.min(count + FEED_BATCH_SIZE, nextFeed.length));
      setHasMoreDialogs(result.hasMoreDialogs);
      setHasMoreReviews(result.hasMoreReviews);
    } catch (loadError) {
      console.error('Failed to load older activity', loadError);
      throw loadError;
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (searchQuery.length > 2) {
      const handler = setTimeout(() => {
        // Check if query starts with @ for user/celebrity search
        const isPersonSearch = searchQuery.startsWith('@');
        const personSearchTerm = isPersonSearch ? searchQuery.slice(1).trim() : '';

        // Search movies (always - no @ required)
        if (!isPersonSearch) {
          Promise.all([
            fetchTMDB("/search/movie", { query: searchQuery }),
            searchTitlesWithPersonContext(searchQuery, { limit: 5 }).catch(() => []),
          ])
            .then(([data, contextualResults]) => {
              if (!cancelled) {
                setSearchResults(mergeContextualTitleResults(
                  contextualResults,
                  data.results || [],
                  5,
                ));
              }
            })
            .catch(() => {
              if (!cancelled) setSearchResults([]);
            });
        } else {
          setSearchResults([]);
        }

        // Search users and celebrities only when @ is used
        if (isPersonSearch && personSearchTerm.length >= 2) {
          // Search app users
          mockDb.searchUsers(personSearchTerm)
            .then(users => {
              if (!cancelled) setUserSearchResults(users);
            })
            .catch(() => {
              if (!cancelled) setUserSearchResults([]);
            });

          // Search celebrities/people from TMDB
          fetchTMDB("/search/person", { query: personSearchTerm })
            .then(data => {
              if (!cancelled) setCelebritySearchResults((data.results || []).slice(0, 5));
            })
            .catch(() => {
              if (!cancelled) setCelebritySearchResults([]);
            });
        } else {
          setUserSearchResults([]);
          setCelebritySearchResults([]);
        }
      }, 500);
      return () => {
        cancelled = true;
        clearTimeout(handler);
      };
    } else {
      setSearchResults([]);
      setUserSearchResults([]);
      setCelebritySearchResults([]);
    }
    return () => {
      cancelled = true;
    };
  }, [searchQuery]);

  const loadData = useCallback(async () => {
    setTrendingLoading(!readTrendingMoviesCache());
    setTrendingError(false);

    try {
      const currentTrends = await fetchTrendingMovies();
      setTrending(currentTrends);
      setTrendingError(currentTrends.length === 0);
    } catch (error) {
      console.warn("Movie trends were unavailable.", error);
      setTrending([]);
      setTrendingError(true);
    } finally {
      setTrendingLoading(false);
    }
  }, []);

  const retryFeed = () => {
    setError(false);
    setLoading(feed.length === 0);
    lastRevalidationAtRef.current = Date.now();
    setFeedRetryKey((key) => key + 1);
    loadData();
  };



  const performSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) navigate(`/search?q=${encodeURIComponent(searchQuery)}`);
  };

  const handleComposeSubmit = async (text: string, id?: string, imageUrl?: string | null, videoData?: any, movieTags?: any[]) => {
    if (id) {
      // Edit existing dialog
      await mockDb.updateDialog(id, text, imageUrl || undefined, videoData, movieTags);
      // Refresh data
      loadData();
    } else {
      await mockDb.createDialog(text, imageUrl || undefined, videoData, movieTags);
    }
    setIsComposeOpen(false);
    setDialogToEdit(null);
  };

  const handleFeedAction = useCallback((action: HomeFeedAction) => {
    switch (action.type) {
      case 'openDialog':
        setSelectedTweet(action.post);
        setIsTweetDetailOpen(true);
        break;
      case 'replyDialog':
        setConversationTarget(conversationTargetFromDialog(action.post));
        break;
      case 'replyReview':
        setConversationTarget(conversationTargetFromReview({ ...action.post, id: getCanonicalReviewId(action.post) }));
        break;
      case 'editDialog':
        setDialogToEdit(action.post);
        setIsComposeOpen(true);
        break;
      case 'editReview':
        setReviewToEdit(action.post);
        setIsReviewEditOpen(true);
        break;
      case 'deleteDialog':
      case 'deleteReview': {
        const isReview = action.type === 'deleteReview';
        setDeleteConfirmation({
          isOpen: true,
          title: isReview ? 'Delete review?' : 'Delete post?',
          message: `This ${isReview ? 'review' : 'post'} and its conversation will be permanently removed.`,
          action: async () => {
            if (isReview) await mockDb.deleteReview(action.post.id);
            else await mockDb.deleteDialog(action.post.id);
            loadData();
          },
        });
        break;
      }
    }
  }, [loadData]);

  const updateCommentCount = (contentType: ConversationContentType, contentId: string, delta: number) => {
    const updateCount = <T extends { id: string; comments?: number }>(item: T): T => (
      item.id === contentId
        ? { ...item, comments: Math.max(0, (item.comments || 0) + delta) }
        : item
    );

    if (contentType === 'dialog') {
      setRealDialogs((items) => items.map(updateCount));
      setSelectedTweet((item) => item ? updateCount(item) : item);
    } else {
      setRealReviews((items) => items.map(updateCount));
    }

    setFeed((items) => items.map((item) => {
      const matchesType = contentType === 'dialog' ? item.type === 'dialog' : item.type === 'review_real';
      return matchesType && item.payload.id === contentId
        ? { ...item, payload: updateCount(item.payload) }
        : item;
    }));
  };

  return (
    <div className="filmee-home relative min-h-dvh pb-36">
      <AppHeader
        compact
        searchPresentation="collapsible"
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        performSearch={performSearch}
        searchResults={searchResults}
        setSearchResults={setSearchResults}
        userSearchResults={userSearchResults}
        setUserSearchResults={setUserSearchResults}
        celebritySearchResults={celebritySearchResults}
        setCelebritySearchResults={setCelebritySearchResults}
        searchLeadingAction={
          <button
            type="button"
            className="home-header-experience"
            data-home-tour-anchor="experience"
            aria-label="Open this week’s theatrical Experience guide"
            title="Experience"
            onClick={() => navigate('/experience')}
          >
            <Projector aria-hidden="true" />
          </button>
        }
        actionButton={
          <Button
            variant="ghost"
            size="icon"
            className="home-header-action rounded-md"
            aria-label="View upcoming releases"
            title="Upcoming releases"
            onClick={() => setIsUpcomingOpen(true)}
          >
            <CalendarDays className="h-5 w-5" strokeWidth={1.8} />
          </Button>
        }
      />

      {newPostCount > 0 && (
        <button
          type="button"
          onClick={() => revealLatestPosts(true)}
          className="fixed left-1/2 top-[calc(env(safe-area-inset-top)+4.5rem)] z-40 min-h-11 -translate-x-1/2 rounded-full border border-[#a78bda]/35 bg-[#17151b] px-4 text-sm font-bold text-[#c8b7ed] shadow-lg transition-transform active:scale-[0.98]"
          aria-live="polite"
        >
          {newPostCount} new {newPostCount === 1 ? 'post' : 'posts'}
        </button>
      )}

      <main className="home-layout relative z-10 mx-auto max-w-[74rem] pb-5 sm:pb-8">
        <h1 className="sr-only">Home</h1>

        <HomeNowStage
          movies={trendingWithReviews}
          isLoading={trendingLoading}
          error={trendingError}
          onRetry={loadData}
        />

        <section aria-labelledby="home-stream-heading" className="home-stream mx-auto max-w-[46rem]">
          <div className="home-stream-heading">
            <h2 id="home-stream-heading">From your community</h2>
          </div>
          {!isOnline && cachedSavedAt && feed.length > 0 && (
            <div className="border-b border-white/10 bg-white/[0.025] px-5 py-2 text-center text-xs font-semibold text-[#aaa3ae]" role="status">
              Showing saved activity · updated {formatRelativeTime(new Date(cachedSavedAt).toISOString())}
            </div>
          )}
          {loading ? (
            <FeedSkeleton />
          ) : error ? (
            <div className="border-b border-red-500/20 bg-red-500/[0.06] p-10 text-center">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
              <p className="font-semibold text-red-400">We couldn't load your cinema feed.</p>
              <p className="mt-1 text-sm text-muted-foreground">Your posts are safe. Try connecting again.</p>
              <Button onClick={retryFeed} className="mt-4 bg-red-500 hover:bg-red-600 text-white">Retry</Button>
            </div>
          ) : (
            <div>
              {feed.length === 0 && (
                <div className="border-b border-white/10 px-6 py-16 text-center">
                  <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#a78bda]/10 text-[#bba8e6]">
                    <RefreshCw className="h-5 w-5" />
                  </div>
                  <h2 className="text-lg font-bold">The reel is quiet—for now.</h2>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[#aaa3ae]">
                    Start a conversation or come back soon for fresh reviews and Dialogs from the community.
                  </p>
                </div>
              )}
              {feed.slice(0, visibleFeedCount).map(item => {
                const username = item.type === 'dialog'
                  ? (item.payload.username || item.payload.user.toLowerCase().replace(/\s+/g, ''))
                  : item.payload.userUsername;
                return (
                  <HomeFeedPost
                    key={`${item.type}:${item.id}`}
                    item={item}
                    reviewCount={userReviewCounts[username] || 0}
                    viewerId={user?.id}
                    viewerUsername={user?.username}
                    onAction={handleFeedAction}
                  />
                );
              })}
              {(visibleFeedCount < feed.length || hasMoreDialogs || hasMoreReviews) && (
                <ActivityFeedLoader
                  key={feedUserId}
                  onLoadMore={loadMoreActivity}
                  progressKey={`${visibleFeedCount}:${feed.length}:${realDialogs.at(-1)?.id}:${realReviews.at(-1)?.id}`}
                  paused={!isOnline && visibleFeedCount >= feed.length}
                />
              )}
            </div>
          )}
        </section>
      </main >

      {currentHomeTour?.open && <HomeTour key={currentHomeTour.userId} onFinish={() => setHomeTourState({ ...currentHomeTour, open: false })} />}
      <PwaInstallPromotion paused={Boolean(currentHomeTour?.eligible)} />

      <ComposeDialog
        isOpen={isComposeOpen}
        onClose={() => {
          setIsComposeOpen(false);
          setDialogToEdit(null);
        }}
        onSubmit={handleComposeSubmit}
        onReviewPosted={loadData}
        dialogToEdit={dialogToEdit}
      />

      <TweetDetail
        isOpen={isTweetDetailOpen}
        onClose={() => {
          setIsTweetDetailOpen(false);
          setSelectedTweet(null);
        }}
        tweet={selectedTweet}
        onCommentCountChange={(contentId, delta) => updateCommentCount('dialog', contentId, delta)}
      />

      <ConversationComposer
        isOpen={!!conversationTarget}
        target={conversationTarget}
        onClose={() => setConversationTarget(null)}
        onOptimisticCountChange={(delta, target) => updateCommentCount(target.contentType, target.contentId, delta)}
      />

      {
        reviewToEdit && (
          <ReviewDialog
            isOpen={isReviewEditOpen}
            onClose={() => {
              setIsReviewEditOpen(false);
              setReviewToEdit(null);
            }}
            movie={{
              id: reviewToEdit.movieId,
              title: reviewToEdit.movieTitle,
              poster: reviewToEdit.moviePoster,
              backdrop: reviewToEdit.movieBackdrop,
              year: reviewToEdit.movieYear,
              media_type: reviewToEdit.mediaType,
            }}
            existingReview={reviewToEdit}
            onReviewPosted={() => {
              loadData();
            }}
          />
        )
      }

      <UpcomingReleasesDialog
        isOpen={isUpcomingOpen}
        onClose={() => setIsUpcomingOpen(false)}
      />

      <ConfirmationModal
        isOpen={deleteConfirmation.isOpen}
        onClose={() => setDeleteConfirmation((confirmation) => ({ ...confirmation, isOpen: false }))}
        onConfirm={deleteConfirmation.action}
        title={deleteConfirmation.title}
        message={deleteConfirmation.message}
        confirmText="Delete"
        isDestructive
      />

    </div >
  );
}
