import React, { useState, useEffect, useRef } from "react";
import { homeFeedStore } from "../utils/homeFeedStore";
import { useNavigate, useLocation } from "react-router-dom";
import { AlertCircle, RefreshCw, CalendarDays } from "lucide-react";
import { Button } from "../components/ui";
import { GlassHeader } from "../components/GlassHeader";
import { LiquidCarousel, type CarouselMovie } from "../components/LiquidCarousel";
import { GlassFeedCard } from "../components/GlassFeedCard";
import { TweetButton } from "../components/TweetButton";
import { ComposeDialog } from "../components/ComposeDialog";
import { ReviewDialog } from "../components/ReviewDialog";
import { TweetDetail } from "../components/TweetDetail";
import { ReviewDetail } from "../components/ReviewDetail";
import { UpcomingReleasesDialog } from "../components/UpcomingReleasesDialog";
import { mockDb, TMDB_IMAGE_BASE, TMDB_BACKDROP_BASE } from "../mockDb";
import { fetchTMDB } from "../services/tmdbService";
import { Dialog, FeedItem, Review, User } from "../types";
import { formatRelativeTime } from "../utils/dateUtils";
import { getBadgeTier } from "../utils/badgeUtils";
import { applyFeedDiversity } from "../utils/feedDiversityUtils";

const TRENDING_TARGET_COUNT = 10;
const TRENDING_MINIMUM_COUNT = 5;
const FEED_BATCH_SIZE = 20;

const normalizeTrendingMovies = (results: unknown): CarouselMovie[] => {
  if (!Array.isArray(results)) return [];

  const seenIds = new Set<string>();
  const movies: CarouselMovie[] = [];

  for (const result of results) {
    if (!result || typeof result !== "object") continue;

    const movie = result as Record<string, unknown>;
    const id = typeof movie.id === "number" || typeof movie.id === "string"
      ? String(movie.id)
      : "";
    const title = typeof movie.title === "string" ? movie.title.trim() : "";
    const posterPath = typeof movie.poster_path === "string" ? movie.poster_path : "";
    const voteAverage = Number(movie.vote_average);

    if (!id || !title || !posterPath || !Number.isFinite(voteAverage) || voteAverage <= 0 || seenIds.has(id)) {
      continue;
    }

    const releaseDate = typeof movie.release_date === "string" ? movie.release_date : undefined;
    const releaseYear = releaseDate ? Number.parseInt(releaseDate.slice(0, 4), 10) : undefined;
    const backdropPath = typeof movie.backdrop_path === "string" ? movie.backdrop_path : "";

    seenIds.add(id);
    movies.push({
      id,
      title,
      media_type: "movie",
      rating: Number(voteAverage.toFixed(1)),
      poster: `${TMDB_IMAGE_BASE}${posterPath}`,
      backdrop: backdropPath ? `${TMDB_BACKDROP_BASE}${backdropPath}` : undefined,
      year: releaseYear && Number.isFinite(releaseYear) ? releaseYear : undefined,
      description: typeof movie.overview === "string" ? movie.overview : undefined,
      releaseDate,
    });

    if (movies.length === TRENDING_TARGET_COUNT) break;
  }

  return movies;
};

const mergeTrendingMovies = (primary: CarouselMovie[], fallback: CarouselMovie[]): CarouselMovie[] => {
  const seenIds = new Set<string>();

  return [...primary, ...fallback]
    .filter((movie) => {
      const id = String(movie.id);
      if (seenIds.has(id)) return false;
      seenIds.add(id);
      return true;
    })
    .slice(0, TRENDING_TARGET_COUNT);
};

export default function Home() {
  const navigate = useNavigate();

  // Scroll persistence: ref for the scrollable container
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Track if we should restore scroll position (only on initial mount when cached)
  const shouldRestoreScrollRef = useRef(homeFeedStore.hasCachedData());
  const savedScrollPositionRef = useRef(homeFeedStore.getScrollPosition());

  // Initialize from cache if available
  const cachedData = homeFeedStore.getFeed();
  const hasCachedData = homeFeedStore.hasCachedData();

  const [feed, setFeed] = useState<FeedItem[]>(cachedData.feed);
  const [visibleFeedCount, setVisibleFeedCount] = useState(FEED_BATCH_SIZE);
  const [trending, setTrending] = useState<CarouselMovie[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingError, setTrendingError] = useState(false);
  const [loading, setLoading] = useState(!hasCachedData);
  const [error, setError] = useState(false);
  const [feedRetryKey, setFeedRetryKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [userSearchResults, setUserSearchResults] = useState<User[]>([]);
  const [celebritySearchResults, setCelebritySearchResults] = useState<any[]>([]);

  // Composer and post detail state
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [dialogToEdit, setDialogToEdit] = useState<Dialog | null>(null);

  // New state for TweetDetail
  const [selectedTweet, setSelectedTweet] = useState<Dialog | null>(null);
  const [isTweetDetailOpen, setIsTweetDetailOpen] = useState(false);

  // New state for ReviewDetail
  const [selectedReview, setSelectedReview] = useState<Review | null>(null);
  const [isReviewDetailOpen, setIsReviewDetailOpen] = useState(false);

  // New state for Review Editing
  const [reviewToEdit, setReviewToEdit] = useState<Review | null>(null);
  const [isReviewEditOpen, setIsReviewEditOpen] = useState(false);

  // New state for Upcoming Releases
  const [isUpcomingOpen, setIsUpcomingOpen] = useState(false);

  const [userReviewCounts, setUserReviewCounts] = useState<Record<string, number>>({});

  // Feed Management - initialize from cache if available
  const [realDialogs, setRealDialogs] = useState<Dialog[]>(cachedData.dialogs);
  const [realReviews, setRealReviews] = useState<Review[]>(cachedData.reviews);


  const location = useLocation();

  useEffect(() => {
    const checkAuth = async () => {
      const user = await mockDb.getMe();
      if (!user) navigate('/');
      else {
        // Always load current movie trends; feed data may be restored from cache.
        // Feed data will be restored from cache if available
        loadData();
      }
    };
    checkAuth();
  }, []);

  // Scroll persistence: restore scroll position after component mounts
  useEffect(() => {
    console.log('[SCROLL DEBUG] Mount - shouldRestore:', shouldRestoreScrollRef.current, 'savedPosition:', savedScrollPositionRef.current);
    if (shouldRestoreScrollRef.current && savedScrollPositionRef.current > 0) {
      // Mark as restored immediately to prevent duplicate attempts
      shouldRestoreScrollRef.current = false;
      const targetPosition = savedScrollPositionRef.current;

      console.log('[SCROLL DEBUG] Scheduling scroll restore to:', targetPosition);
      // Wait for DOM to be fully rendered before restoring scroll
      // Note: We intentionally don't clear this timeout on unmount because
      // React StrictMode unmounts very quickly, and we want the scroll to happen
      setTimeout(() => {
        console.log('[SCROLL DEBUG] Executing scrollTo:', targetPosition);
        window.scrollTo({ top: targetPosition, behavior: 'instant' });
      }, 150);
    }
  }, []);

  // Scroll persistence: save scroll position on scroll events (not just unmount)
  // This is necessary because the scroll position gets reset before unmount cleanup runs
  useEffect(() => {
    let lastScrollY = 0;
    let hasScrolledInSession = false;

    const handleScroll = () => {
      lastScrollY = window.scrollY;
      hasScrolledInSession = true;
      // Save immediately on each scroll
      homeFeedStore.saveScrollPosition(lastScrollY);
    };

    // Add scroll listener
    window.addEventListener('scroll', handleScroll, { passive: true });

    // Cleanup: only save if user actually scrolled in this session
    return () => {
      window.removeEventListener('scroll', handleScroll);
      console.log('[SCROLL DEBUG] Unmount - hasScrolled:', hasScrolledInSession, 'lastY:', lastScrollY);
      // Only save if user scrolled in this session, don't overwrite good values with 0
      if (hasScrolledInSession && lastScrollY > 0) {
        homeFeedStore.saveScrollPosition(lastScrollY);
      }
    };
  }, []);

  // Scroll persistence: save feed data whenever it changes
  useEffect(() => {
    if (feed.length > 0) {
      homeFeedStore.saveFeed(feed, realDialogs, realReviews);
    }
  }, [feed, realDialogs, realReviews]);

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
          const review = await mockDb.getReview(state.openPostId);
          if (review) {
            setSelectedReview(review);
            setIsReviewDetailOpen(true);
          }
        } else {
          // Fallback: Try dialog first, then review
          const dialog = await mockDb.getDialog(state.openPostId);
          if (dialog) {
            setSelectedTweet(dialog);
            setIsTweetDetailOpen(true);
          } else {
            const review = await mockDb.getReview(state.openPostId);
            if (review) {
              setSelectedReview(review);
              setIsReviewDetailOpen(true);
            }
          }
        }
      }
    };

    handleNotificationNavigation();
  }, [location]);

  useEffect(() => {
    // Track if we've received the first real data from subscriptions
    let hasReceivedDialogs = false;
    let hasReceivedReviews = false;
    let dialogsSettled = false;
    let reviewsSettled = false;
    let failedSources = 0;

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
        // Keep any cached feed usable if the network is temporarily unavailable.
        setError(failedSources === 2 && !homeFeedStore.hasCachedData());
      }
    };

    const unsub1 = mockDb.subscribeToDialogs((dialogs) => {
      // Only update if we receive actual data, or if this isn't our first callback
      // This prevents empty arrays from overwriting cached data on subscription init
      if (dialogs.length > 0 || hasReceivedDialogs) {
        setRealDialogs(dialogs);
      }
      hasReceivedDialogs = true;
      settleSource('dialogs');
    }, () => settleSource('dialogs', true));

    const unsub2 = mockDb.subscribeToReviews((reviews) => {
      if (reviews.length > 0 || hasReceivedReviews) {
        setRealReviews(reviews);
      }
      hasReceivedReviews = true;
      settleSource('reviews');
    }, () => settleSource('reviews', true));

    return () => { unsub1(); unsub2(); };
  }, [feedRetryKey]);

  useEffect(() => {
    const loadReviewCounts = async () => {
      // Collect usernames from both reviews AND dialogs
      const reviewUsernames = realReviews.map(r => r.userUsername).filter((u): u is string => !!u);
      const dialogUsernames = realDialogs.map(d => d.username).filter((u): u is string => !!u);
      const usernames = [...new Set([...reviewUsernames, ...dialogUsernames])];

      const counts: Record<string, number> = {};
      await Promise.all(
        usernames.map(async (username) => {
          try {
            // Use badge-eligible count (max 5 reviews/day count toward badges)
            const count = await mockDb.getBadgeEligibleReviewCount(username as string);
            counts[username as string] = count;
          } catch (e) { }
        })
      );
      setUserReviewCounts(counts);
    };
    if (realReviews.length > 0 || realDialogs.length > 0) {
      loadReviewCounts();
    }
  }, [realReviews, realDialogs]);

  useEffect(() => {
    const dItems: FeedItem[] = realDialogs.map(d => ({ type: 'dialog', id: d.id, payload: d }));
    const rItems: FeedItem[] = realReviews.map(r => ({ type: 'review_real', id: r.id, payload: r }));
    const all = [...dItems, ...rItems];
    all.sort((a, b) => {
      const dateA = a.payload.createdAt || '';
      const dateB = b.payload.createdAt || '';
      if (dateA > dateB) return -1;
      if (dateA < dateB) return 1;
      return 0;
    });
    // Apply diversity: max 2 consecutive posts per user
    const diverseFeed = applyFeedDiversity(all, 2);
    setFeed(diverseFeed);
  }, [realDialogs, realReviews]);

  useEffect(() => {
    if (searchQuery.length > 2) {
      const handler = setTimeout(() => {
        // Check if query starts with @ for user/celebrity search
        const isPersonSearch = searchQuery.startsWith('@');
        const personSearchTerm = isPersonSearch ? searchQuery.slice(1).trim() : '';

        // Search movies (always - no @ required)
        if (!isPersonSearch) {
          fetchTMDB("/search/movie", { query: searchQuery })
            .then(data => {
              setSearchResults((data.results || []).slice(0, 5));
            })
            .catch(err => {
              setSearchResults([]);
            });
        } else {
          setSearchResults([]);
        }

        // Search users and celebrities only when @ is used
        if (isPersonSearch && personSearchTerm.length >= 2) {
          // Search app users
          mockDb.searchUsers(personSearchTerm)
            .then(users => setUserSearchResults(users))
            .catch(() => setUserSearchResults([]));

          // Search celebrities/people from TMDB
          fetchTMDB("/search/person", { query: personSearchTerm })
            .then(data => {
              setCelebritySearchResults((data.results || []).slice(0, 5));
            })
            .catch(() => {
              setCelebritySearchResults([]);
            });
        } else {
          setUserSearchResults([]);
          setCelebritySearchResults([]);
        }
      }, 500);
      return () => { clearTimeout(handler); };
    } else {
      setSearchResults([]);
      setUserSearchResults([]);
      setCelebritySearchResults([]);
    }
  }, [searchQuery]);

  const loadData = async () => {
    setTrendingLoading(true);
    setTrendingError(false);

    let dailyMovies: CarouselMovie[] = [];

    try {
      const dailyData = await fetchTMDB("/trending/movie/day");
      dailyMovies = normalizeTrendingMovies(dailyData?.results);
    } catch (error) {
      console.warn("Daily movie trends were unavailable; trying weekly trends.", error);
    }

    let weeklyMovies: CarouselMovie[] = [];
    if (dailyMovies.length < TRENDING_MINIMUM_COUNT) {
      try {
        const weeklyData = await fetchTMDB("/trending/movie/week");
        weeklyMovies = normalizeTrendingMovies(weeklyData?.results);
      } catch (error) {
        console.warn("Weekly movie trends were unavailable.", error);
      }
    }

    const currentTrends = mergeTrendingMovies(dailyMovies, weeklyMovies);
    setTrending(currentTrends);
    setTrendingError(currentTrends.length === 0);
    setTrendingLoading(false);
  };

  const retryFeed = () => {
    setError(false);
    setLoading(true);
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

  const handleDeleteDialog = async (id: string) => {
    if (window.confirm("Are you sure you want to delete this post?")) {
      await mockDb.deleteDialog(id);
      loadData();
    }
  };

  const handleDeleteReview = async (id: string) => {
    if (window.confirm("Are you sure you want to delete this review?")) {
      await mockDb.deleteReview(id);
      loadData();
    }
  };

  return (
    <div className="relative min-h-dvh bg-background pb-36 text-foreground">
      <GlassHeader
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        performSearch={performSearch}
        searchResults={searchResults}
        setSearchResults={setSearchResults}
        userSearchResults={userSearchResults}
        setUserSearchResults={setUserSearchResults}
        celebritySearchResults={celebritySearchResults}
        setCelebritySearchResults={setCelebritySearchResults}
        actionButton={
          <Button
            variant="ghost"
            size="icon"
            aria-label="View upcoming releases"
            title="Upcoming releases"
            className="border border-purple-400/15 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 hover:text-purple-300"
            onClick={() => setIsUpcomingOpen(true)}
          >
            <CalendarDays className="w-6 h-6" />
          </Button>
        }
      />

      <main className="relative z-10 mx-auto max-w-[46rem] px-4 py-5 sm:px-7 sm:py-8">
        <div className="mb-5 px-1">
          <h1 className="text-[1.7rem] font-black tracking-[-0.045em] text-foreground sm:text-4xl">Home</h1>
        </div>

        {/* Trending Section */}
        <section aria-label="Trending films" className="mb-8">
          <LiquidCarousel
            movies={trending}
            showTrendingLabel
            isLoading={trendingLoading}
            error={trendingError}
            onRetry={loadData}
          />
        </section>

        <section aria-labelledby="latest-heading">
          <div className="border-b border-border/80 px-1 pb-3">
            <h2 id="latest-heading" className="text-lg font-black tracking-[-0.025em] text-foreground">Latest activity</h2>
          </div>

          {loading ? (
            <div className="divide-y divide-border/70">
              {[1, 2, 3].map(i => <div key={i} className="h-52 animate-pulse bg-muted/20" />)}
            </div>
          ) : error ? (
            <div className="cinema-card border-red-500/20 bg-red-500/8 p-10 text-center">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
              <p className="font-semibold text-red-400">We couldn't load your cinema feed.</p>
              <p className="mt-1 text-sm text-muted-foreground">Your posts are safe. Try connecting again.</p>
              <Button onClick={retryFeed} className="mt-4 bg-red-500 hover:bg-red-600 text-white">Retry</Button>
            </div>
          ) : (
            <div>
              {feed.length === 0 && (
                <div className="border-b border-border/70 px-6 py-16 text-center">
                  <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <RefreshCw className="h-5 w-5" />
                  </div>
                  <h2 className="text-lg font-bold">The reel is quiet—for now.</h2>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                    Start a conversation or come back soon for fresh reviews and Dialogs from the community.
                  </p>
                </div>
              )}
              {feed.slice(0, visibleFeedCount).map((item) => {
                // Map FeedItem to GlassFeedCard props
                let props: any = {};

                if (item.type === 'dialog') {
                  const d = item.payload as Dialog;
                  // Calculate automatic badge based on review count
                  const dialogUsername = d.username || d.user.toLowerCase().replace(/\s+/g, '');
                  const dialogReviewCount = userReviewCounts[dialogUsername] || 0;
                  const autoTier = getBadgeTier(dialogReviewCount);
                  // Map tier to badge type
                  const autoBadge = autoTier === 'beginner' ? 'bronze' : autoTier === 'movie-buff' ? 'silver' : autoTier === 'seasoned' ? 'gold' : null;
                  // Blue tick is always manual and takes priority. Otherwise use auto OR stored (whichever exists)
                  const storedBadge = d.userVerificationBadge;
                  const finalBadge = storedBadge === 'blue' ? 'blue' : (autoBadge || storedBadge);

                  props = {
                    id: d.id,
                    user: {
                      name: d.user,
                      username: dialogUsername,
                      avatar: d.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${d.user.toLowerCase()}`,
                      verificationBadge: finalBadge
                    },
                    content: d.text,
                    timestamp: formatRelativeTime(d.createdAt),
                    stats: {
                      likes: d.likes || 0,
                      retweets: d.reposts || 0,
                      comments: d.comments || 0
                    },
                    image: d.imageUrl,
                    videoUrl: d.videoUrl,
                    videoStartTime: d.videoStartTime,
                    videoEndTime: d.videoEndTime,
                    movieTags: d.movieTags,
                    isLiked: mockDb.currentUser?.id && d.likedBy?.includes(mockDb.currentUser.id),
                    isRetweeted: mockDb.currentUser?.id && d.repostedBy?.includes(mockDb.currentUser.id),
                    isRetweet: !!d.isRetweet,
                    retweetedBy: d.isRetweet ? (d.retweetedByUsername && mockDb.currentUser?.username && d.retweetedByUsername === mockDb.currentUser.username ? "You" : d.retweetedBy) : undefined,
                    // Prediction-specific props
                    isPrediction: d.isPrediction,
                    predictionMovie: d.predictionMovie,
                    onLike: async () => await mockDb.toggleDialogLike(d.id),
                    onRetweet: async () => await mockDb.toggleDialogRepost(d.id),
                    onComment: () => navigate('/reply', { state: { replyingTo: d } }),
                    onUserClick: () => navigate(`/profile/${d.username || d.user.toLowerCase().replace(/\s+/g, '')}`),
                    onEdit: (mockDb.currentUser?.id === d.userId || (!d.userId && mockDb.currentUser?.username === d.username)) && !d.isPrediction ? () => {
                      setDialogToEdit(d);
                      setIsComposeOpen(true);
                    } : undefined,
                    onDelete: (mockDb.currentUser?.id === d.userId || (!d.userId && mockDb.currentUser?.username === d.username)) ? () => handleDeleteDialog(d.id) : undefined,
                    onClick: () => {
                      setSelectedTweet(d);
                      setIsTweetDetailOpen(true);
                    }
                  };
                } else if (item.type === 'review_real') {
                  const r = item.payload as Review;
                  // Calculate automatic badge based on review count
                  const reviewCount = userReviewCounts[r.userUsername] || 0;
                  const autoTier = getBadgeTier(reviewCount);
                  // Map tier to badge type
                  const autoBadge = autoTier === 'beginner' ? 'bronze' : autoTier === 'movie-buff' ? 'silver' : autoTier === 'seasoned' ? 'gold' : null;
                  // Blue tick is always manual and takes priority. Otherwise use auto OR stored (whichever exists)
                  const storedBadge = r.userVerificationBadge;
                  const finalBadge = storedBadge === 'blue' ? 'blue' : (autoBadge || storedBadge);

                  props = {
                    id: r.id,
                    user: {
                      name: r.userDisplayName,
                      username: r.userUsername,
                      avatar: r.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${r.userUsername}`,
                      verificationBadge: finalBadge
                    },
                    content: r.text,
                    timestamp: formatRelativeTime(r.createdAt),
                    stats: {
                      likes: r.likes || 0,
                      retweets: r.reposts || 0,
                      comments: r.comments || 0
                    },
                    movie: {
                      title: r.movieTitle,
                      year: r.movieYear,
                      rating: r.rating,
                      poster: r.moviePoster,
                      backdrop: r.movieBackdrop
                    },
                    isLiked: mockDb.currentUser?.id && r.likedBy?.includes(mockDb.currentUser.id),
                    isRetweeted: mockDb.currentUser?.id && r.repostedBy?.includes(mockDb.currentUser.id),
                    isRetweet: !!r.isRetweet,
                    isSpoiler: r.isSpoiler,
                    retweetedBy: r.isRetweet ? (r.retweetedByUsername && mockDb.currentUser?.username && r.retweetedByUsername === mockDb.currentUser.username ? "You" : r.retweetedBy) : undefined,
                    onLike: async () => await mockDb.toggleReviewLike(r.id),
                    onRetweet: async () => await mockDb.toggleReviewRepost(r.id),
                    onComment: () => {
                      const d: Dialog = {
                        id: r.id,
                        user: r.userDisplayName,
                        username: r.userUsername,
                        userAvatar: r.userAvatar,
                        text: r.text,
                        createdAt: r.createdAt,
                        likes: r.likes,
                        comments: r.comments,
                        reposts: r.reposts,
                        likedBy: r.likedBy,
                        repostedBy: r.repostedBy
                      };
                      navigate('/reply', { state: { replyingTo: d } });
                    },
                    onUserClick: () => navigate(`/profile/${r.userUsername}`),
                    onMovieClick: () => navigate(`/${r.mediaType || 'movie'}/${r.movieId}`),
                    onEdit: (mockDb.currentUser?.id === r.userId || (!r.userId && mockDb.currentUser?.username === r.userUsername)) ? () => {
                      setReviewToEdit(r);
                      setIsReviewEditOpen(true);
                    } : undefined,
                    onDelete: (mockDb.currentUser?.id === r.userId || (!r.userId && mockDb.currentUser?.username === r.userUsername)) ? () => handleDeleteReview(r.id) : undefined,
                    onClick: () => {
                      setSelectedReview(r);
                      setIsReviewDetailOpen(true);
                    }
                  };
                }

                return (
                  <GlassFeedCard
                    key={item.id}
                    {...props}
                  />
                );
              })}
              {visibleFeedCount < feed.length && (
                <div className="flex justify-center border-b border-border/70 py-5">
                  <Button
                    variant="outline"
                    className="min-h-11 rounded-xl px-5"
                    onClick={() => setVisibleFeedCount((count) => Math.min(count + FEED_BATCH_SIZE, feed.length))}
                  >
                    Load more activity
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>
      </main >

      <TweetButton onClick={() => {
        setDialogToEdit(null);
        setIsComposeOpen(true);
      }} />

      <ComposeDialog
        isOpen={isComposeOpen}
        onClose={() => {
          setIsComposeOpen(false);
          setDialogToEdit(null);
        }}
        onSubmit={handleComposeSubmit}
        dialogToEdit={dialogToEdit}
      />

      <TweetDetail
        isOpen={isTweetDetailOpen}
        onClose={() => {
          setIsTweetDetailOpen(false);
          setSelectedTweet(null);
        }}
        tweet={selectedTweet}
      />

      <ReviewDetail
        isOpen={isReviewDetailOpen}
        onClose={() => {
          setIsReviewDetailOpen(false);
          setSelectedReview(null);
        }}
        review={selectedReview}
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

    </div >
  );
}
