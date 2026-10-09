import { useOpenReview } from '../components/ReviewNavigation';
import { useRouteVisibleRef } from '../components/RouteVisibility';
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { subscribeWithFeedRecovery } from '../utils/feedSubscription';
import { homeFeedStore } from "../utils/homeFeedStore";
import { useNavigate, useLocation } from "react-router-dom";
import { AlertCircle, RefreshCw, CalendarDays, Trophy } from "lucide-react";
import { Button, getDocumentScrollPosition, isDocumentScrollLocked } from "../components/ui";
import { BoxOfficeButton } from "../components/BoxOfficeButton";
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
import { mockDb, type FeedPageCursor } from "../mockDb";
import { useAuth } from "../components/AuthProvider";
import { fetchTMDB } from "../services/tmdbService";
import { fetchTrendingMovies, readTrendingMoviesCache } from "../services/trendingMovieService";
import { searchCatalogue } from "../services/catalogueSearch";
import { expandSearchAliases, rankSearchResults } from "../services/searchRelevance";
import { ConversationContentType, ConversationTarget, Dialog, FeedItem, Review, User } from "../types";
import { formatRelativeTime } from "../utils/dateUtils";
import {
  anchorViewerRepostCopies,
  applyFeedDiversity,
  dedupeCanonicalFeedItems,
  isViewerOwnedRepost,
  type FeedViewerIdentity,
} from "../utils/feedDiversityUtils";
import { getCanonicalReviewId } from "../utils/reviewLinks";
import { shouldShowHomeTour } from "../utils/homeTour";
import { getConfirmedMissingHomePosts, getHomePostId, getNewHomePosts, withoutDeletedHomePosts, withoutMissingHomePosts } from "../utils/homeFeedReconciliation";
import { getRepostActivityUpdates, reconcileRepostActivity, subscribeToRepostActivity, withoutUnrepostedViewerCopies } from '../utils/postActivityEvents';
import { useScrollDiagnosticElement, useScrollDiagnosticState } from '../components/ScrollDiagnostics';
import { recordScrollDiagnostic, scrollDiagnosticIdentity } from '../utils/scrollDiagnostics';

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
  const openReviewPage = useOpenReview();
  const { user } = useAuth();
  const feedViewer = useMemo<FeedViewerIdentity>(() => ({
    userId: user?.id,
    username: user?.username,
  }), [user?.id, user?.username]);

  // Initialize from cache if available
  const cachedNavigation = homeFeedStore.getNavigationSnapshot(user?.id);
  const cacheMetadata = homeFeedStore.getCacheMetadata();
  const cachedData = cachedNavigation ?? (cacheMetadata.userId === user?.id && (cacheMetadata.expiresAt ?? 0) > Date.now()
    ? homeFeedStore.getFeed() : { feed: [], dialogs: [], reviews: [], savedAt: null });
  const hasCachedData = cachedData.feed.length > 0;

  const [feed, setFeed] = useState<FeedItem[]>(cachedData.feed);
  const [visibleFeedCount, setVisibleFeedCount] = useState(cachedNavigation?.visibleFeedCount ?? FEED_BATCH_SIZE);
  const [trending, setTrending] = useState<CarouselMovie[]>(() => readTrendingMoviesCache() ?? []);
  const [trendingInterestCounts, setTrendingInterestCounts] = useState<Record<string, number>>({});
  const [trendingLoading, setTrendingLoading] = useState(() => !readTrendingMoviesCache());
  const [trendingError, setTrendingError] = useState(false);
  const [loading, setLoading] = useState(!hasCachedData);
  const [error, setError] = useState(false);
  const [feedRetryKey, setFeedRetryKey] = useState(0);
  const [feedUserId, setFeedUserId] = useState<string | null>(null);
  const [hasMoreDialogs, setHasMoreDialogs] = useState(cachedNavigation?.hasMoreDialogs ?? false);
  const [hasMoreReviews, setHasMoreReviews] = useState(cachedNavigation?.hasMoreReviews ?? false);
  const [newPostCount, setNewPostCount] = useState(0);
  const [deleteError, setDeleteError] = useState<string | null>(null);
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
  const visibleDialogsRef = React.useRef(realDialogs);
  const visibleReviewsRef = React.useRef(realReviews);
  visibleDialogsRef.current = realDialogs;
  visibleReviewsRef.current = realReviews;
  // Retain the live high-water mark when optimistic deletion empties a source.
  const newestDialogCreatedAtRef = React.useRef('');
  const newestReviewCreatedAtRef = React.useRef('');
  const pagedDialogsRef = React.useRef<Dialog[]>(cachedNavigation?.pagedDialogs ?? []);
  const pagedReviewsRef = React.useRef<Review[]>(cachedNavigation?.pagedReviews ?? []);
  // Query cursors follow raw Firestore rows, including reposts whose originals
  // have disappeared. Visible/hydrated rows cannot reliably mark page boundaries.
  const dialogCursorRef = React.useRef<FeedPageCursor | null>(cachedNavigation?.dialogCursor ?? null);
  const reviewCursorRef = React.useRef<FeedPageCursor | null>(cachedNavigation?.reviewCursor ?? null);
  const dialogsPagedRef = React.useRef(cachedNavigation?.dialogsPaged ?? false);
  const reviewsPagedRef = React.useRef(cachedNavigation?.reviewsPaged ?? false);
  const liveDialogsRef = React.useRef<Dialog[]>([]);
  const liveReviewsRef = React.useRef<Review[]>([]);
  const pendingDialogsRef = React.useRef<Dialog[]>([]);
  const pendingReviewsRef = React.useRef<Review[]>([]);
  const dialogRepostUpdatesRef = React.useRef(getRepostActivityUpdates(user?.id, 'dialogs'));
  const reviewRepostUpdatesRef = React.useRef(getRepostActivityUpdates(user?.id, 'reviews'));
  const initialDeletedPosts = homeFeedStore.getDeletedPostIds(user?.id);
  const deletedDialogsRef = React.useRef(initialDeletedPosts.dialogs);
  const deletedReviewsRef = React.useRef(initialDeletedPosts.reviews);
  const deletionPromisesRef = React.useRef(new Map<string, Promise<void>>());
  const receivedDialogsRef = React.useRef(false);
  const receivedReviewsRef = React.useRef(false);
  const acceptedDialogsRef = React.useRef(false);
  const acceptedReviewsRef = React.useRef(false);
  const isNearTopRef = React.useRef(true);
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
      const interestCount = movie.isUpcoming ? trendingInterestCounts[String(movie.id)] || 0 : undefined;
      if (!movieReviews?.length) return interestCount === undefined ? movie : { ...movie, interestCount };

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
        interestCount,
      };
    });
  }, [realReviews, trending, trendingInterestCounts]);

  useEffect(() => {
    const upcomingMovieIds = trending
      .filter(movie => movie.isUpcoming && movie.media_type !== 'tv')
      .map(movie => String(movie.id));
    let active = true;
    if (upcomingMovieIds.length === 0) {
      setTrendingInterestCounts({});
      return () => { active = false; };
    }
    if (typeof mockDb.getMovieInterestCounts !== 'function') return () => { active = false; };
    void mockDb.getMovieInterestCounts(upcomingMovieIds)
      .then(counts => { if (active) setTrendingInterestCounts(counts); })
      .catch(() => { if (active) setTrendingInterestCounts({}); });
    return () => { active = false; };
  }, [trending]);


  const location = useLocation();
  const routeVisibleRef = useRouteVisibleRef();

  useEffect(() => {
    recordScrollDiagnostic('HOME_AUTH_EFFECT', { stage: 'start' });
    if (!user) return;
    let active = true;
    const startFeed = async () => {
        if (homeFeedStore.getCacheMetadata().userId !== user.id) {
          setRealDialogs([]);
          setRealReviews([]);
          setFeed([]);
          setCachedSavedAt(null);
          setLoading(true);
        }
        setCanPersistFeed(false);
        acceptedDialogsRef.current = false;
        acceptedReviewsRef.current = false;
        receivedDialogsRef.current = false;
        receivedReviewsRef.current = false;
        liveDialogsRef.current = [];
        liveReviewsRef.current = [];
        newestDialogCreatedAtRef.current = '';
        newestReviewCreatedAtRef.current = '';
        pendingDialogsRef.current = [];
        pendingReviewsRef.current = [];
        dialogRepostUpdatesRef.current = getRepostActivityUpdates(user.id, 'dialogs');
        reviewRepostUpdatesRef.current = getRepostActivityUpdates(user.id, 'reviews');
        pagedDialogsRef.current = [];
        pagedReviewsRef.current = [];
        dialogCursorRef.current = null;
        reviewCursorRef.current = null;
        dialogsPagedRef.current = false;
        reviewsPagedRef.current = false;
        setNewPostCount(0);
        const navigation = homeFeedStore.getNavigationSnapshot(user.id);
        if (navigation) {
          pagedDialogsRef.current = reconcileRepostActivity(navigation.pagedDialogs, dialogRepostUpdatesRef.current, { userId: user.id, username: user.username });
          pagedReviewsRef.current = reconcileRepostActivity(navigation.pagedReviews, reviewRepostUpdatesRef.current, { userId: user.id, username: user.username });
          dialogCursorRef.current = navigation.dialogCursor ?? null;
          reviewCursorRef.current = navigation.reviewCursor ?? null;
          dialogsPagedRef.current = navigation.dialogsPaged ?? false;
          reviewsPagedRef.current = navigation.reviewsPaged ?? false;
          setVisibleFeedCount(navigation.visibleFeedCount);
          setHasMoreDialogs(navigation.hasMoreDialogs);
          setHasMoreReviews(navigation.hasMoreReviews);
        }
        // Session pagination must be restored before synchronous live callbacks.
        // AuthenticatedRoute already resolved this account. Network listeners
        // and trends need not wait for another profile check or IndexedDB.
        setError(false);
        setFeedUserId(user.id);
        void loadData();
        const restored = await homeFeedStore.hydrate(user.id);
        if (!active) return;
        recordScrollDiagnostic('HOME_AUTH_EFFECT', { stage: 'cache hydrated', restored: Boolean(restored), cachedCount: restored?.feed.length });
        homeFeedStore.setActiveUser(user.id);
        const deletedPosts = homeFeedStore.getDeletedPostIds(user.id);
        deletedDialogsRef.current = deletedPosts.dialogs;
        deletedReviewsRef.current = deletedPosts.reviews;
        if (restored) {
          const viewerIdentity = { userId: user.id, username: user.username };
          const restoredDialogs = reconcileRepostActivity(restored.dialogs, dialogRepostUpdatesRef.current, viewerIdentity);
          const restoredReviews = reconcileRepostActivity(restored.reviews, reviewRepostUpdatesRef.current, viewerIdentity);
          if (!receivedDialogsRef.current) setRealDialogs(restoredDialogs);
          if (!receivedReviewsRef.current) setRealReviews(restoredReviews);
          if (!receivedDialogsRef.current && !receivedReviewsRef.current) {
            setFeed(buildHomeFeed(restoredDialogs, restoredReviews, { userId: user.id, username: user.username }));
          }
          setCachedSavedAt(restored.savedAt);
          if (restored.feed.length > 0) setLoading(false);
        }
    };
    void startFeed().catch(error => {
      if (active) console.warn('Saved activity could not be restored', error);
    });
    return () => { active = false; };
  }, [user?.id]);

  // Scroll persistence: save scroll position on scroll events (not just unmount)
  // This is necessary because the scroll position gets reset before unmount cleanup runs
  useEffect(() => {
    let lastScrollY = 0;
    let hasScrolledInSession = false;

    const handleScroll = () => {
      if (!routeVisibleRef.current || isDocumentScrollLocked()) return;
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
      dialogCursor: dialogCursorRef.current,
      reviewCursor: reviewCursorRef.current,
      dialogsPaged: dialogsPagedRef.current,
      reviewsPaged: reviewsPagedRef.current,
    });
  }, [canPersistFeed, feed, feedUserId, hasMoreDialogs, hasMoreReviews, loading, realDialogs, realReviews, visibleFeedCount]);

  // A deletion can settle after this page has unmounted. The account-scoped
  // store broadcasts rollback to whichever Home instance is now visible.
  useEffect(() => {
    if (!feedUserId) return;
    return homeFeedStore.onPostChange((change) => {
      if (change.userId !== feedUserId) return;
      const deleted = homeFeedStore.getDeletedPostIds(feedUserId);
      deletedDialogsRef.current = deleted.dialogs;
      deletedReviewsRef.current = deleted.reviews;
      const reconcile = <T extends Dialog | Review>(current: T[], restored: T[], ids: ReadonlySet<string>) => (
        withoutDeletedHomePosts(change.deleted ? current : mergeFeedSource(current, restored), ids)
      );
      liveDialogsRef.current = reconcile(liveDialogsRef.current, change.dialogs, deleted.dialogs);
      liveReviewsRef.current = reconcile(liveReviewsRef.current, change.reviews, deleted.reviews);
      pagedDialogsRef.current = reconcile(pagedDialogsRef.current, change.pagedDialogs, deleted.dialogs);
      pagedReviewsRef.current = reconcile(pagedReviewsRef.current, change.pagedReviews, deleted.reviews);
      pendingDialogsRef.current = withoutDeletedHomePosts(pendingDialogsRef.current, deleted.dialogs);
      pendingReviewsRef.current = withoutDeletedHomePosts(pendingReviewsRef.current, deleted.reviews);
      setRealDialogs(current => reconcile(current, change.dialogs, deleted.dialogs));
      setRealReviews(current => reconcile(current, change.reviews, deleted.reviews));
      setFeed(current => current.filter(item => !(
        (change.type === 'dialog' ? item.type === 'dialog' : item.type === 'review_real')
        && getHomePostId(item.payload) === change.postId && change.deleted
      )));
      setNewPostCount(pendingDialogsRef.current.length + pendingReviewsRef.current.length);
      if (!change.deleted) setDeleteError(`Couldn’t delete this ${change.type === 'review' ? 'review' : 'post'}. Please try again.`);
    });
  }, [feedUserId]);

  useEffect(() => {
    if (!feedUserId) return;
    return subscribeToRepostActivity(update => {
      if (update.userId !== feedUserId || update.userId !== feedViewer.userId || mockDb.currentUser?.id !== update.userId) return;
      const isReview = update.collection === 'reviews';
      const updates = isReview ? reviewRepostUpdatesRef.current : dialogRepostUpdatesRef.current;
      updates.set(update.originalId, update);
      const reconcile = <T extends Dialog | Review>(posts: T[]) => reconcileRepostActivity(posts, updates, feedViewer)
        .map(post => getHomePostId(post) === update.originalId
          ? { ...post, repostedBy: update.repostedBy, reposts: update.repostedBy.length } : post);
      if (isReview) {
        liveReviewsRef.current = reconcile(liveReviewsRef.current);
        pagedReviewsRef.current = reconcile(pagedReviewsRef.current);
        pendingReviewsRef.current = reconcile(pendingReviewsRef.current);
        setRealReviews(current => reconcile(update.repost ? mergeFeedSource(current, [update.repost as Review]) : current));
      } else {
        liveDialogsRef.current = reconcile(liveDialogsRef.current);
        pagedDialogsRef.current = reconcile(pagedDialogsRef.current);
        pendingDialogsRef.current = reconcile(pendingDialogsRef.current);
        setRealDialogs(current => reconcile(update.repost ? mergeFeedSource(current, [update.repost as Dialog]) : current));
      }
      setNewPostCount(pendingDialogsRef.current.length + pendingReviewsRef.current.length);
    });
  }, [feedUserId, feedViewer]);

  useEffect(() => {
    setVisibleFeedCount((count) => Math.max(FEED_BATCH_SIZE, Math.min(count, Math.max(feed.length, FEED_BATCH_SIZE))));
  }, [feed.length]);

  // Handle navigation from notifications
  useEffect(() => {
    const handleNotificationNavigation = async () => {
      const state = location.state as { openPostId?: string; openPostType?: 'dialog' | 'review' } | null;
      if (state?.openPostId) {
        // Consume only this intent. Router keys/indexes and modal metadata are
        // required by Back navigation and must survive a notification open.
        const { openPostId: _id, openPostType: _type, ...remaining } = window.history.state?.usr ?? {};
        window.history.replaceState({ ...window.history.state, usr: remaining }, document.title);

        if (state.openPostType === 'dialog') {
          const dialog = await mockDb.getDialog(state.openPostId);
          if (dialog) {
            setSelectedTweet(dialog);
            setIsTweetDetailOpen(true);
          }
        } else if (state.openPostType === 'review') {
          openReviewPage(state.openPostId);
        } else {
          // Fallback: Try dialog first, then review
          const dialog = await mockDb.getDialog(state.openPostId);
          if (dialog) {
            setSelectedTweet(dialog);
            setIsTweetDetailOpen(true);
          } else {
            const review = await mockDb.getReview(state.openPostId);
            if (review) {
              openReviewPage(review);
            }
          }
        }
      }
    };

    void handleNotificationNavigation().catch(error => console.error('Unable to open linked post', error));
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
      recordScrollDiagnostic('HOME_REVALIDATION', { force, routeVisible: routeVisibleRef.current, online: navigator.onLine, visibility: document.visibilityState });
      if (!routeVisibleRef.current || !navigator.onLine || document.visibilityState === 'hidden') return;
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
    recordScrollDiagnostic('HOME_SUBSCRIBE', { feedRetryKey, feedUserId, viewerId: feedViewer.userId, username: feedViewer.username });

    let dialogsSettled = false;
    let reviewsSettled = false;
    let dialogsFailed = false;
    let reviewsFailed = false;
    let active = true;

    const settleSource = (source: 'dialogs' | 'reviews', failed = false) => {
      if (!active) return;
      if (source === 'dialogs') { dialogsSettled = true; dialogsFailed = failed; }
      else { reviewsSettled = true; reviewsFailed = failed; }
      const hasPosts = liveDialogsRef.current.length > 0 || liveReviewsRef.current.length > 0
        || visibleDialogsRef.current.length > 0 || visibleReviewsRef.current.length > 0;
      // Paint a useful source immediately. Empty-state decisions still wait for
      // both sources, and a late success clears an earlier connection failure.
      if (hasPosts || (dialogsSettled && reviewsSettled)) setLoading(false);
      setError(!hasPosts && dialogsSettled && reviewsSettled && (dialogsFailed || reviewsFailed));
      if (acceptedDialogsRef.current && acceptedReviewsRef.current && !dialogsFailed && !reviewsFailed) {
        setCanPersistFeed(true);
      }
    };

    type DialogSnapshot = { snapshot: Dialog[]; window?: import('../mockDb').LiveFeedWindow };
    type ReviewSnapshot = { snapshot: Review[]; window?: import('../mockDb').LiveFeedWindow };
    const unsub1 = subscribeWithFeedRecovery<DialogSnapshot>(
      (next, fail) => mockDb.subscribeToDialogs((snapshot, window) => next({ snapshot, window }), fail),
      ({ snapshot, window }) => {

      if (!active) return;
      recordScrollDiagnostic('HOME_SNAPSHOT', () => ({ source: 'dialogs', count: snapshot.length, ids: snapshot.map(post => post.id) }));
      const dialogs = reconcileRepostActivity(withoutDeletedHomePosts(snapshot, deletedDialogsRef.current), dialogRepostUpdatesRef.current, feedViewer);
      const firstNetworkSnapshot = !acceptedDialogsRef.current;
      receivedDialogsRef.current = true;
      const missing = firstNetworkSnapshot || window?.hydrating ? [] : getConfirmedMissingHomePosts(liveDialogsRef.current, dialogs,
        window?.cursor ?? snapshot.at(-1) ?? null, window?.hasMore ?? snapshot.length === 30);
      pagedDialogsRef.current = withoutMissingHomePosts(pagedDialogsRef.current, missing);
      pagedDialogsRef.current = withoutUnrepostedViewerCopies(pagedDialogsRef.current, dialogs, feedViewer);
      const newDialogs = firstNetworkSnapshot ? [] : getNewHomePosts(liveDialogsRef.current, dialogs, newestDialogCreatedAtRef.current).filter((dialog) => (
        !isViewerOwnedRepost(dialog, feedViewer)
      ));
      pendingDialogsRef.current = withoutMissingHomePosts(withoutDeletedHomePosts(pendingDialogsRef.current, deletedDialogsRef.current), missing);
      pendingDialogsRef.current = withoutUnrepostedViewerCopies(pendingDialogsRef.current, dialogs, feedViewer);
      newestDialogCreatedAtRef.current = snapshot.reduce((newest, post) => post.createdAt > newest ? post.createdAt : newest, newestDialogCreatedAtRef.current);
      liveDialogsRef.current = dialogs;
      if (!window?.hydrating) acceptedDialogsRef.current = true;

      if (window?.hydrating) {
        setRealDialogs(current => mergeFeedSource(current, dialogs));
      } else if (firstNetworkSnapshot || isNearTopRef.current) {
        setRealDialogs(mergeFeedSource(dialogs, pagedDialogsRef.current));
        if (isNearTopRef.current && (pendingDialogsRef.current.length > 0 || pendingReviewsRef.current.length > 0)) {
          revealLatestPosts(false);
        }
      } else {
        const pendingIds = new Set(pendingDialogsRef.current.map((dialog) => dialog.id));
        const pendingUpdates = dialogs.filter((dialog) => pendingIds.has(dialog.id));
        pendingDialogsRef.current = mergeFeedSource(pendingDialogsRef.current, [...newDialogs, ...pendingUpdates]);
        setNewPostCount(pendingDialogsRef.current.length + pendingReviewsRef.current.length);
        setRealDialogs((current) => updateVisibleFeedSource(withoutUnrepostedViewerCopies(withoutMissingHomePosts(current, missing), dialogs, feedViewer), dialogs, pagedDialogsRef.current));
      }
      if (!dialogsPagedRef.current) {
        dialogCursorRef.current = window?.cursor ?? (snapshot.at(-1) ? {
          id: snapshot.at(-1)!.id, createdAt: snapshot.at(-1)!.createdAt,
        } : null);
        setHasMoreDialogs(window?.hasMore ?? snapshot.length === 30);
      }
      settleSource('dialogs');
    }, () => settleSource('dialogs', true), { isReady: value => !value.window?.hydrating });

    const unsub2 = subscribeWithFeedRecovery<ReviewSnapshot>(
      (next, fail) => mockDb.subscribeToReviews((snapshot, window) => next({ snapshot, window }), fail),
      ({ snapshot, window }) => {
      if (!active) return;
      recordScrollDiagnostic('HOME_SNAPSHOT', () => ({ source: 'reviews', count: snapshot.length, ids: snapshot.map(post => post.id) }));
      const reviews = reconcileRepostActivity(withoutDeletedHomePosts(snapshot, deletedReviewsRef.current), reviewRepostUpdatesRef.current, feedViewer);
      const firstNetworkSnapshot = !acceptedReviewsRef.current;
      receivedReviewsRef.current = true;
      const missing = firstNetworkSnapshot || window?.hydrating ? [] : getConfirmedMissingHomePosts(liveReviewsRef.current, reviews,
        window?.cursor ?? snapshot.at(-1) ?? null, window?.hasMore ?? snapshot.length === 30);
      pagedReviewsRef.current = withoutMissingHomePosts(pagedReviewsRef.current, missing);
      pagedReviewsRef.current = withoutUnrepostedViewerCopies(pagedReviewsRef.current, reviews, feedViewer);
      const newReviews = firstNetworkSnapshot ? [] : getNewHomePosts(liveReviewsRef.current, reviews, newestReviewCreatedAtRef.current).filter((review) => (
        !isViewerOwnedRepost(review, feedViewer)
      ));
      pendingReviewsRef.current = withoutMissingHomePosts(withoutDeletedHomePosts(pendingReviewsRef.current, deletedReviewsRef.current), missing);
      pendingReviewsRef.current = withoutUnrepostedViewerCopies(pendingReviewsRef.current, reviews, feedViewer);
      newestReviewCreatedAtRef.current = snapshot.reduce((newest, post) => post.createdAt > newest ? post.createdAt : newest, newestReviewCreatedAtRef.current);
      liveReviewsRef.current = reviews;
      if (!window?.hydrating) acceptedReviewsRef.current = true;

      if (window?.hydrating) {
        setRealReviews(current => mergeFeedSource(current, reviews));
      } else if (firstNetworkSnapshot || isNearTopRef.current) {
        setRealReviews(mergeFeedSource(reviews, pagedReviewsRef.current));
        if (isNearTopRef.current && (pendingDialogsRef.current.length > 0 || pendingReviewsRef.current.length > 0)) {
          revealLatestPosts(false);
        }
      } else {
        const pendingIds = new Set(pendingReviewsRef.current.map((review) => review.id));
        const pendingUpdates = reviews.filter((review) => pendingIds.has(review.id));
        pendingReviewsRef.current = mergeFeedSource(pendingReviewsRef.current, [...newReviews, ...pendingUpdates]);
        setNewPostCount(pendingDialogsRef.current.length + pendingReviewsRef.current.length);
        setRealReviews((current) => updateVisibleFeedSource(withoutUnrepostedViewerCopies(withoutMissingHomePosts(current, missing), reviews, feedViewer), reviews, pagedReviewsRef.current));
      }
      if (!reviewsPagedRef.current) {
        reviewCursorRef.current = window?.cursor ?? (snapshot.at(-1) ? {
          id: snapshot.at(-1)!.id, createdAt: snapshot.at(-1)!.createdAt,
        } : null);
        setHasMoreReviews(window?.hasMore ?? snapshot.length === 30);
      }
      settleSource('reviews');
    }, () => settleSource('reviews', true), { isReady: value => !value.window?.hydrating });

    return () => { recordScrollDiagnostic('HOME_UNSUBSCRIBE', { feedRetryKey, feedUserId }); active = false; unsub1(); unsub2(); };
  }, [feedRetryKey, feedUserId, feedViewer]);

  useEffect(() => {
    const loadReviewCounts = async () => {
      // The two live windows read at most 60 rows; resolving missing repost
      // originals adds at most one lookup per distinct original in each window.
      // Keep the initial badge lookup bounded to 12 authors as well.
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
    recordScrollDiagnostic('HOME_BUILD_FEED_EFFECT', { dialogs: realDialogs.length, reviews: realReviews.length, viewerId: feedViewer.userId });
    setFeed(buildHomeFeed(realDialogs, realReviews, feedViewer));
  }, [feedViewer, realDialogs, realReviews]);

  const loadMoreActivity = async () => {
    if (visibleFeedCount < feed.length) {
      setVisibleFeedCount((count) => Math.min(count + FEED_BATCH_SIZE, feed.length));
      return;
    }
    if (!hasMoreDialogs && !hasMoreReviews) return;

    const generation = feedRequestGenerationRef.current;
    const dialogsAtRequest = new Map(visibleDialogsRef.current.map(post => [post.id, post]));
    const reviewsAtRequest = new Map(visibleReviewsRef.current.map(post => [post.id, post]));
    try {
      const result = await mockDb.getOlderFeedPage(
        hasMoreDialogs ? dialogCursorRef.current : null,
        hasMoreReviews ? reviewCursorRef.current : null,
      );
      if (generation !== feedRequestGenerationRef.current) return;

      if (hasMoreDialogs) {
        dialogsPagedRef.current = true;
        dialogCursorRef.current = result.dialogCursor;
      }
      if (hasMoreReviews) {
        reviewsPagedRef.current = true;
        reviewCursorRef.current = result.reviewCursor;
      }
      const dialogs = reconcileRepostActivity(withoutDeletedHomePosts(result.dialogs, deletedDialogsRef.current), dialogRepostUpdatesRef.current, feedViewer);
      const reviews = reconcileRepostActivity(withoutDeletedHomePosts(result.reviews, deletedReviewsRef.current), reviewRepostUpdatesRef.current, feedViewer);
      // The page request may have started before a local deletion.
      const mergePage = <T extends Dialog | Review>(current: T[], incoming: T[], atRequest: Map<string, T>) => {
        const changed = new Map(current.filter(post => atRequest.get(post.id) !== post).map(post => [post.id, post]));
        return mergeFeedSource(current, incoming.map(post => changed.get(post.id) ?? post));
      };
      pagedDialogsRef.current = mergePage(pagedDialogsRef.current, dialogs, dialogsAtRequest);
      pagedReviewsRef.current = mergePage(pagedReviewsRef.current, reviews, reviewsAtRequest);
      const nextDialogs = reconcileRepostActivity(withoutDeletedHomePosts(mergePage(visibleDialogsRef.current, dialogs, dialogsAtRequest), deletedDialogsRef.current), dialogRepostUpdatesRef.current, feedViewer);
      const nextReviews = reconcileRepostActivity(withoutDeletedHomePosts(mergePage(visibleReviewsRef.current, reviews, reviewsAtRequest), deletedReviewsRef.current), reviewRepostUpdatesRef.current, feedViewer);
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
    const controller = new AbortController();
    setSearchResults([]);
    setCelebritySearchResults([]);
    if (searchQuery.length > 2) {
      const handler = setTimeout(() => {
        // Check if query starts with @ for user/celebrity search
        const isPersonSearch = searchQuery.startsWith('@');
        const personSearchTerm = isPersonSearch ? searchQuery.slice(1).trim() : '';

        // Titles and actors share normal search; @ additionally searches members.
        if (!isPersonSearch) {
          const publish = (data: { results: any[] }) => {
            if (cancelled) return;
            setSearchResults(data.results.filter(result => result.media_type === 'movie' || result.media_type === 'tv').slice(0, 5));
            setCelebritySearchResults(data.results[0]?.media_type === 'person'
              ? data.results.filter(result => result.media_type === 'person').slice(0, 3) : []);
          };
          void searchCatalogue(searchQuery, { signal: controller.signal, onResults: publish })
            .then(publish).catch(() => {
              if (!cancelled) { setSearchResults([]); setCelebritySearchResults([]); }
            });
        } else {
          setSearchResults([]);
        }

        // Search app members when @ is used, keeping the existing people shortcut.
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
          fetchTMDB("/search/person", { query: expandSearchAliases(personSearchTerm), include_adult: 'false' }, controller.signal)
            .then(data => {
              if (!cancelled) setCelebritySearchResults(rankSearchResults((data.results || []).map((person: any) => ({ ...person, media_type: 'person' })), personSearchTerm).slice(0, 5));
            })
            .catch(() => {
              if (!cancelled) setCelebritySearchResults([]);
            });
        } else {
          setUserSearchResults([]);
        }
      }, 300);
      return () => {
        cancelled = true;
        controller.abort();
        clearTimeout(handler);
      };
    } else {
      setSearchResults([]);
      setUserSearchResults([]);
      setCelebritySearchResults([]);
    }
    return () => {
      cancelled = true;
      controller.abort();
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
        const postId = getHomePostId(action.post);
        setDeleteConfirmation({
          isOpen: true,
          title: isReview ? 'Delete review?' : 'Delete post?',
          message: `This ${isReview ? 'review' : 'post'} and its conversation will be permanently removed.`,
          action: async () => {
            if (!feedUserId) return;
            const type = isReview ? 'review' : 'dialog';
            const deletionKey = `${type}:${postId}`;
            const pendingOperation = deletionPromisesRef.current.get(deletionKey);
            if (pendingOperation) return pendingOperation;

            const operation = Promise.resolve().then(async () => {
              setDeleteError(null);
              const deletedIds = isReview ? deletedReviewsRef.current : deletedDialogsRef.current;
              deletedIds.add(postId);
              homeFeedStore.removePost(feedUserId, type, postId);

              const removeRows = <T extends Dialog | Review>(
                visible: T[],
                setVisible: React.Dispatch<React.SetStateAction<T[]>>,
                live: React.MutableRefObject<T[]>,
                paged: React.MutableRefObject<T[]>,
                pending: React.MutableRefObject<T[]>,
              ) => {
                const matches = (post: T) => getHomePostId(post) === postId;
                const removed = {
                  visible: visible.filter(matches), live: live.current.filter(matches),
                  paged: paged.current.filter(matches), pending: pending.current.filter(matches),
                };
                const filter = (posts: T[]) => withoutDeletedHomePosts(posts, deletedIds);
                live.current = filter(live.current);
                paged.current = filter(paged.current);
                pending.current = filter(pending.current);
                setVisible(filter);
                return () => {
                  live.current = filter(mergeFeedSource(live.current, removed.live));
                  paged.current = filter(mergeFeedSource(paged.current, removed.paged));
                  pending.current = filter(mergeFeedSource(pending.current, removed.pending));
                  setVisible((current) => filter(mergeFeedSource(current, removed.visible)));
                };
              };
              const restoreRows = isReview
                ? removeRows(visibleReviewsRef.current, setRealReviews, liveReviewsRef, pagedReviewsRef, pendingReviewsRef)
                : removeRows(visibleDialogsRef.current, setRealDialogs, liveDialogsRef, pagedDialogsRef, pendingDialogsRef);
              setFeed((current) => current.filter((item) => (
                (isReview ? item.type !== 'review_real' : item.type !== 'dialog')
                || getHomePostId(item.payload) !== postId
              )));
              setNewPostCount(pendingDialogsRef.current.length + pendingReviewsRef.current.length);

              try {
                if (isReview) await mockDb.deleteReview(postId);
                else await mockDb.deleteDialog(postId);
                homeFeedStore.confirmPostDeletion(feedUserId, type, postId);
              } catch {
                // Never revive an old account's post after the viewer switches.
                if (homeFeedStore.getCacheMetadata().userId !== feedUserId) return;
                homeFeedStore.restorePost(feedUserId, type, postId);
                restoreRows();
                setNewPostCount(pendingDialogsRef.current.length + pendingReviewsRef.current.length);
                setDeleteError(`Couldn’t delete this ${isReview ? 'review' : 'post'}. Please try again.`);
              } finally {
                deletionPromisesRef.current.delete(deletionKey);
              }
            });
            deletionPromisesRef.current.set(deletionKey, operation);
            return operation;
          },
        });
        break;
      }
    }
  }, [feedUserId]);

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

  const homeDiagnosticRef = useScrollDiagnosticElement('Home DOM');
  const feedDiagnosticRef = useScrollDiagnosticElement('Feed container');
  const feedListDiagnosticRef = useScrollDiagnosticElement('Feed list DOM');
  useScrollDiagnosticState('Home', () => ({
    userId: user?.id, parentAccountKey: user?.id ?? 'guest', routeKey: location.key, routePath: location.pathname,
    routeVisible: routeVisibleRef.current, feedReference: scrollDiagnosticIdentity(feed), feedCount: feed.length,
    feedOrder: feed.map(item => `${item.type}:${item.id}`).join('|'), itemKeyPattern: 'type:id',
    visibleFeedCount, loading, error, feedRetryKey, feedUserId, canPersistFeed, hasMoreDialogs, hasMoreReviews,
    realDialogsReference: scrollDiagnosticIdentity(realDialogs), realReviewsReference: scrollDiagnosticIdentity(realReviews),
    trendingLoading, trendingCount: trending.length, isOnline, newPostCount, selectedTweetId: selectedTweet?.id,
    isTweetDetailOpen, reviewToEditId: reviewToEdit?.id, isReviewEditOpen, isComposeOpen, isUpcomingOpen,
    conversationTarget: scrollDiagnosticIdentity(conversationTarget), homeTourOpen: currentHomeTour?.open,
    cachedSavedAt, deleteConfirmationOpen: deleteConfirmation.isOpen, deleteError, dialogToEditId: dialogToEdit?.id,
    searchQueryLength: searchQuery.length, searchResults: searchResults.length, userSearchResults: userSearchResults.length,
    celebritySearchResults: celebritySearchResults.length, authorCountsReference: scrollDiagnosticIdentity(userReviewCounts),
  }));
  return (
    <div ref={homeDiagnosticRef} className="filmee-home relative min-h-dvh pb-36">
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
          <>
          <button type="button" className="home-header-leaderboard" aria-label="Open leaderboard" title="Leaderboard" onClick={() => navigate('/leaderboard')}>
            <Trophy aria-hidden="true" />
          </button>
          <BoxOfficeButton />
          </>
        }
        actionButton={
          <button
            type="button"
            className="home-header-action"
            aria-label="View upcoming releases"
            title="Upcoming releases"
            onClick={() => setIsUpcomingOpen(true)}
          >
            <CalendarDays aria-hidden="true" />
          </button>
        }
      />

      {newPostCount > 0 && (
        <button
          type="button"
          onClick={() => revealLatestPosts(true)}
          className="fixed left-1/2 top-[calc(env(safe-area-inset-top)+4.5rem)] z-40 min-h-11 -translate-x-1/2 rounded-full border border-[color:var(--cinema-accent,#a78bda)]/35 bg-[color:var(--cinema-card,#17151b)] px-4 text-sm font-bold text-[color:var(--cinema-accent,#c8b7ed)] shadow-lg transition-transform active:scale-[0.98]"
          aria-live="polite"
        >
          {newPostCount} new {newPostCount === 1 ? 'post' : 'posts'}
        </button>
      )}

      {deleteError && (
        <div role="alert" className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3 rounded-xl border border-red-400/30 bg-red-50 dark:bg-[#24191d] px-4 py-3 text-sm text-red-800 dark:text-red-100 shadow-xl">
          <span className="flex-1">{deleteError}</span>
          <button type="button" className="min-h-11 px-2 font-semibold" onClick={() => setDeleteError(null)}>Dismiss</button>
        </div>
      )}

      <main className="home-layout relative z-10 mx-auto max-w-[74rem] pb-5 sm:pb-8">
        <h1 className="sr-only">Home</h1>

        <HomeNowStage
          movies={trendingWithReviews}
          isLoading={trendingLoading}
          error={trendingError}
          onRetry={loadData}
        />

        <section ref={feedDiagnosticRef} aria-labelledby="home-stream-heading" className="home-stream mx-auto max-w-[46rem]">
          <div className="home-stream-heading">
            <h2 id="home-stream-heading">From your community</h2>
          </div>
          {!isOnline && cachedSavedAt && feed.length > 0 && (
            <div className="border-b border-white/10 bg-white/[0.025] px-5 py-2 text-center text-xs font-semibold text-[color:var(--cinema-secondary,#aaa3ae)]" role="status">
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
            <div ref={feedListDiagnosticRef}>
              {feed.length === 0 && (
                <div className="border-b border-white/10 px-6 py-16 text-center">
                  <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[color:var(--cinema-accent,#a78bda)]/10 text-[color:var(--cinema-accent,#bba8e6)]">
                    <RefreshCw className="h-5 w-5" />
                  </div>
                  <h2 className="text-lg font-bold">The reel is quiet—for now.</h2>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[color:var(--cinema-secondary,#aaa3ae)]">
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
                  progressKey={`${visibleFeedCount}:${feed.length}:${dialogCursorRef.current?.id}:${reviewCursorRef.current?.id}`}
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
