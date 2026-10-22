
export interface Movie {
  id: string;
  title: string;
  year?: number;
  runtime?: number;
  genres?: string[];
  poster?: string;
  backdrop?: string;
  synopsis?: string;
  rating?: number;
  director?: string;
  cast?: CastMember[];
  media_type?: 'movie' | 'tv' | 'person';
  release_date?: string;
  /** Upcoming movie with no reliable public release date yet. */
  releasePending?: boolean;
  first_air_date?: string;
  vote_count?: number;
  vote_average?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  searchContext?: string;
}

export interface MovieTag {
  id: string;           // TMDB movie/TV ID
  title: string;        // Movie title for display
  tagName: string;      // Normalized name (e.g., "spidermannowayhome")
  displayTitle?: string; // Full display title with year (e.g., "Spider-Man: No Way Home (2021)")
  media_type: 'movie' | 'tv';
  poster?: string;
  backdrop?: string;
  year?: string;        // Release year
}

export interface Person {
  id: string;
  name: string;
  profile_path?: string;
  biography?: string;
  known_for_department?: string;
  birthday?: string;
  place_of_birth?: string;
  known_for?: Movie[];
  popularity?: number;
}

export interface CastMember {
  name: string;
  character: string;
  profile: string;
}

export type ReviewRatingMode = 'reaction' | 'stars';

export interface Review {
  id: string;
  movieId: string;
  movieTitle: string;
  moviePoster: string;
  movieBackdrop?: string; // Added for large card display
  movieYear?: number;
  mediaType?: 'movie' | 'tv'; // Added for correct navigation
  rating: number; // Reaction: 1–4. Stars: 0.5–5 in half-star increments.
  ratingMode?: ReviewRatingMode; // Missing on legacy reviews means 'reaction'.

  userId: string;
  userDisplayName: string;
  userUsername: string;
  userAvatar?: string;
  userVerificationBadge?: 'bronze' | 'silver' | 'blue' | 'gold' | null; // Added: Verification Badge

  text: string;
  createdAt: string;

  likes: number;
  likedBy: string[];
  comments: number;
  reposts: number;
  repostedBy: string[];
  isRetweet?: boolean;
  retweetedBy?: string;
  retweetedByUsername?: string;
  retweetedByUserId?: string;
  originalAuthorId?: string;
  originalId?: string;
  isSpoiler?: boolean;
  tmdbRefreshedAt?: string;
}

export interface Dialog {
  id: string;
  userId?: string;      // Added: User ID for notifications
  user: string;         // Display Name
  username?: string;    // Added: Actual @username
  userAvatar?: string;  // Added: Profile Image URL
  userVerificationBadge?: 'bronze' | 'silver' | 'blue' | 'gold' | null; // Added: Verification Badge
  text: string;
  imageUrl?: string;    // Added: Image for the tweet/dialog
  videoUrl?: string;    // Added: Video for the tweet/dialog
  videoStartTime?: number; // Added: Start time for trimmed video
  videoEndTime?: number;   // Added: End time for trimmed video
  createdAt: string;
  isRepost?: boolean;
  likes?: number;
  likedBy?: string[];   // Added: List of user IDs who liked
  comments?: number;
  reposts?: number;
  repostedBy?: string[]; // Added: List of user IDs who reposted
  isRetweet?: boolean;
  retweetedBy?: string;
  retweetedByUsername?: string;
  retweetedByUserId?: string;
  originalAuthorId?: string;
  originalId?: string;
  movieTags?: MovieTag[]; // Tagged movies in text (for dialogs only)
  // Prediction-specific fields
  isPrediction?: boolean;  // True if this dialog was created from a prediction
  predictionMovie?: {      // Movie the prediction was for
    id: string;
    title: string;
    poster?: string;
    mediaType?: 'movie' | 'tv';
  };
  tmdbRefreshedAt?: string;
}

export interface Comment {
  id: string;
  dialogId: string;
  userId?: string; // Added: User ID for reliable updates
  user: string;
  username: string;
  userAvatar?: string;
  text: string;
  createdAt: string;
  likes: number;
  likedBy?: string[];
  parentId?: string; // ID of the comment being replied to (for nesting)
}

export type ConversationContentType = 'dialog' | 'review';

/**
 * A route-independent description of the content a user is replying to.
 * Keeping this separate from Dialog/Review lets every surface use the same
 * composer without navigating away from (and unmounting) the feed below it.
 */
export interface ConversationTarget {
  contentType: ConversationContentType;
  contentId: string;
  parentCommentId?: string;
  author: {
    userId?: string;
    displayName: string;
    username: string;
    avatar?: string;
  };
  excerpt: string;
  createdAt: string;
  initialText?: string;
}

export type ReplyTarget = ConversationTarget;

export type ConversationReplyPosted = (
  comment: Comment,
  target: ConversationTarget,
) => void;

export interface User {
  id: string;
  username: string;
  displayName: string;
  email?: string;     // Added
  password?: string;  // Added
  bio?: string;
  profileImageUrl?: string;
  isProfileSetup: boolean;
  requiresEmailVerification?: boolean; // Immutable signup policy; absent on legacy profiles
  signupProvider?: 'google'; // Absent on existing password accounts; immutable after creation
  googleProfileSetupCompleted?: boolean; // Google members explicitly confirm their chosen profile once
  emailVerified?: boolean; // Derived from Firebase Auth, never authoritative in Firestore
  accountDeletionPending?: boolean;
  theme?: 'dark' | 'light'; // Theme preference
  isAdmin?: boolean;  // Added: Admin role
  isSuspended?: boolean; // Added: Suspended status
  verificationBadge?: 'bronze' | 'silver' | 'blue' | 'gold' | null; // Added: Verification Badge
  badgeEligibleReviewCount?: number; // Denormalized count maintained by the review trigger
  lastHomeOpenedAt?: string; // Used to offer a refresher after a long absence
  instagramUrl?: string; // Added: Instagram profile URL
  twitterUrl?: string;   // Added: Twitter/X profile URL
  profileCover?: ProfileCover | null;
}

export interface ProfileCover {
  imageUrl: string;
  movieId: string;
  mediaType: 'movie' | 'tv';
  title: string;
}

export interface UserMovie {
  id: string;
  userId: string;
  movieId: string;
  status: 'watched' | 'watchlist';
  rating?: number;
  personalNote?: string;
  dateAdded: string;
  movie: Movie;
  tmdbRefreshedAt?: string;
}

export interface MovieInterest {
  id: string;
  userId: string;
  movieId: string;
  status: 'interested';
  dateAdded: string;
  movie: Movie;
}

export interface Trailer {
  id: string;
  movieId: string;
  title: string;
  trailerTitle: string;
  key: string;
  poster: string;
  overview: string;
  release_date: string;
  vote_average: number;
  youtubeUrl: string;
  embedUrl: string;
}

export interface FeedItem {
  type: 'review' | 'dialog' | 'review_real';
  id: string;
  payload: any;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;     // Short version for card
  content: string;     // Longer/Full version for modal
  imageUrl: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  author?: string;
  readTime?: string; // Estimated
  originalDate: Date; // For sorting
}

export interface Notification {
  id: string;
  recipientId: string; // Recipient of the activity notification
  senderId: string;    // User who performed the action
  senderName: string;
  senderUsername?: string; // Added for navigation
  senderAvatar?: string;
  type: 'like' | 'repost' | 'comment' | 'follow' | 'mention';
  postId: string;      // ID of the liked dialog
  contentType?: 'dialog' | 'review'; // Added: Type of content for navigation
  commentId?: string; // The comment involved in a reply or comment-like notification
  parentCommentId?: string; // Parent of the reply; also distinguishes a liked reply
  postText?: string;   // Snippet of the post
  createdAt: string;
  read: boolean;
}

export interface Follow {
  id: string;
  followerId: string;
  followingId: string;
  createdAt: string;
}

export interface Report {
  id: string;
  reason: string;
  tweetId: string;
  reportedBy: string; // userId
  reportedUser: string; // userId
  status: 'Pending' | 'Reviewed' | 'Resolved';
  timestamp: string;
}

/**
 * Prediction - "The Vault" for the Receipts Engine
 * Users can lock in predictions for unreleased movies.
 * IMPORTANT: predictionText is IMMUTABLE after creation (enforced by Firestore rules)
 */
export interface Prediction {
  id: string;
  userId: string;                    // auth.uid - creator of prediction
  movieId: string;                   // TMDB ID
  movieTitle: string;                // Display title
  moviePoster?: string;              // Optional poster for UI
  mediaType?: 'movie' | 'tv';        // TMDB endpoint used to refresh metadata
  predictionText: string;            // The user's theory (IMMUTABLE after creation)
  createdAt: string;                 // ISO timestamp
  status: 'locked' | 'revealed';     // locked = waiting, revealed = resolved
  outcome: 'correct' | 'incorrect' | null;  // null until revealed
  linkedReviewId: string | null;     // ID of review when resolved
  linkedDialogId?: string;           // ID of dialog post when shared to feed
  tmdbRefreshedAt?: string;
}
