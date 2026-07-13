/**
 * Singleton store to persist home feed state across navigations.
 * This allows the feed to maintain its scroll position and data
 * when users navigate to comment, search, view movie details, or switch tabs.
 * 
 * Now includes localStorage persistence so data survives page refreshes.
 */

import { FeedItem, Dialog, Review } from '../types';

// localStorage keys
const STORAGE_KEYS = {
    FEED: 'filmee_feed_cache',
    FEED_TAB: 'filmee_feed_tab',
    TIMESTAMP: 'filmee_feed_timestamp',
    VERSION: 'filmee_cache_version',
};

// Cache version - increment this to force clear all user caches
const CACHE_VERSION = 3;

// Auto-clear old cache versions on module load
try {
    const storedVersion = localStorage.getItem(STORAGE_KEYS.VERSION);
    if (storedVersion !== String(CACHE_VERSION)) {
        console.log('[homeFeedStore] Cache version mismatch, clearing old cache');
        localStorage.removeItem(STORAGE_KEYS.FEED);
        localStorage.removeItem(STORAGE_KEYS.TIMESTAMP);
        localStorage.removeItem(STORAGE_KEYS.FEED_TAB);
        localStorage.setItem(STORAGE_KEYS.VERSION, String(CACHE_VERSION));
    }
} catch {
    // Ignore localStorage errors
}


// Cache expiry: 5 minutes (in milliseconds)
const CACHE_EXPIRY_MS = 5 * 60 * 1000;

// Helper to check if cache is still valid
const isCacheValid = (): boolean => {
    try {
        const timestamp = localStorage.getItem(STORAGE_KEYS.TIMESTAMP);
        if (!timestamp) return false;
        const cacheAge = Date.now() - parseInt(timestamp, 10);
        return cacheAge < CACHE_EXPIRY_MS;
    } catch {
        return false;
    }
};

// Helper to load from localStorage
const loadFromStorage = (): { feed: FeedItem[], dialogs: Dialog[], reviews: Review[] } | null => {
    try {
        if (!isCacheValid()) {
            // The feed includes embedded movie posters/titles. Remove the expired
            // payload instead of merely ignoring it so provider metadata cannot
            // remain in browser storage indefinitely.
            localStorage.removeItem(STORAGE_KEYS.FEED);
            localStorage.removeItem(STORAGE_KEYS.TIMESTAMP);
            return null;
        }
        const stored = localStorage.getItem(STORAGE_KEYS.FEED);
        if (!stored) return null;
        return JSON.parse(stored);
    } catch {
        return null;
    }
};

// Maximum items to cache (to prevent localStorage quota exceeded)
const MAX_CACHED_ITEMS = 30;

// Strip large fields from items to reduce cache size
const stripLargeFields = (item: any): any => {
    if (!item) return item;
    const { imageUrl, videoUrl, movieBackdrop, ...rest } = item;
    // Keep poster but remove backdrop (smaller)
    return rest;
};

// Helper to save to localStorage
const saveToStorage = (feed: FeedItem[], dialogs: Dialog[], reviews: Review[]) => {
    try {
        // Limit items to prevent quota exceeded error
        const limitedFeed = feed.slice(0, MAX_CACHED_ITEMS).map(item => ({
            ...item,
            payload: stripLargeFields(item.payload)
        }));
        const limitedDialogs = dialogs.slice(0, MAX_CACHED_ITEMS).map(stripLargeFields);
        const limitedReviews = reviews.slice(0, MAX_CACHED_ITEMS).map(stripLargeFields);

        const data = JSON.stringify({
            feed: limitedFeed,
            dialogs: limitedDialogs,
            reviews: limitedReviews
        });

        console.log('[homeFeedStore] Saving to localStorage, size:', (data.length / 1024).toFixed(1), 'KB');
        localStorage.setItem(STORAGE_KEYS.FEED, data);
        localStorage.setItem(STORAGE_KEYS.TIMESTAMP, Date.now().toString());
    } catch (e) {
        // localStorage might be full or disabled - fail silently
        console.warn('[homeFeedStore] Failed to save to localStorage:', e);
    }
};


// Initialize from localStorage if available
const storedData = loadFromStorage();
console.log('[homeFeedStore] Init - storedData:', storedData ? `${storedData.feed?.length} feed items, ${storedData.dialogs?.length} dialogs, ${storedData.reviews?.length} reviews` : 'null');

// Cached state - persists across component mounts/unmounts
let cachedFeed: FeedItem[] = storedData?.feed || [];
let cachedRealDialogs: Dialog[] = storedData?.dialogs || [];
let cachedRealReviews: Review[] = storedData?.reviews || [];
let cachedFeedTab: 'dialogs' | 'reviews' = (() => {
    try {
        const tab = localStorage.getItem(STORAGE_KEYS.FEED_TAB);
        return (tab === 'dialogs') ? 'dialogs' : 'reviews';
    } catch {
        return 'reviews';
    }
})();



// Separate scroll positions for each tab
let cachedDialogsScrollPosition: number = 0;
let cachedReviewsScrollPosition: number = 0;

export const homeFeedStore = {
    /**
     * Save the current feed state
     */
    saveFeed: (feed: FeedItem[], dialogs: Dialog[], reviews: Review[]) => {
        cachedFeed = feed;
        cachedRealDialogs = dialogs;
        cachedRealReviews = reviews;
        // Persist to localStorage for page refresh survival
        saveToStorage(feed, dialogs, reviews);
    },

    /**
     * Get the cached feed state
     */
    getFeed: () => ({
        feed: cachedFeed,
        dialogs: cachedRealDialogs,
        reviews: cachedRealReviews,
    }),

    /**
     * Save scroll position for a specific tab
     */
    saveTabScrollPosition: (tab: 'dialogs' | 'reviews', position: number) => {
        if (tab === 'dialogs') {
            cachedDialogsScrollPosition = position;
        } else {
            cachedReviewsScrollPosition = position;
        }
    },

    /**
     * Get scroll position for a specific tab
     */
    getTabScrollPosition: (tab: 'dialogs' | 'reviews') => {
        return tab === 'dialogs' ? cachedDialogsScrollPosition : cachedReviewsScrollPosition;
    },

    /**
     * Legacy: Save the current scroll position (uses current tab)
     */
    saveScrollPosition: (position: number) => {
        if (cachedFeedTab === 'dialogs') {
            cachedDialogsScrollPosition = position;
        } else {
            cachedReviewsScrollPosition = position;
        }
    },

    /**
     * Legacy: Get the cached scroll position (uses current tab)
     */
    getScrollPosition: () => {
        return cachedFeedTab === 'dialogs' ? cachedDialogsScrollPosition : cachedReviewsScrollPosition;
    },

    /**
     * Save the active feed tab
     */
    saveFeedTab: (tab: 'dialogs' | 'reviews') => {
        cachedFeedTab = tab;
        // Persist to localStorage
        try {
            localStorage.setItem(STORAGE_KEYS.FEED_TAB, tab);
        } catch {
            // Ignore localStorage errors
        }
    },

    /**
     * Get the cached feed tab
     */
    getFeedTab: () => cachedFeedTab,

    /**
     * Check if there is cached data available
     */
    hasCachedData: () => cachedFeed.length > 0,

    /**
     * Clear all cached data (useful for logout or force refresh)
     */
    clearCache: () => {
        cachedFeed = [];
        cachedDialogsScrollPosition = 0;
        cachedReviewsScrollPosition = 0;
        cachedRealDialogs = [];
        cachedRealReviews = [];
        cachedFeedTab = 'reviews';
        // Clear localStorage
        try {
            localStorage.removeItem(STORAGE_KEYS.FEED);
            localStorage.removeItem(STORAGE_KEYS.FEED_TAB);
            localStorage.removeItem(STORAGE_KEYS.TIMESTAMP);
        } catch {
            // Ignore localStorage errors
        }
    },
    /**
     * Event emitter for scroll-to-top (when home button is tapped while on home)
     */
    scrollToTopListeners: [] as (() => void)[],

    onScrollToTop: (callback: () => void) => {
        console.log('[SCROLL-TO-TOP] Registering listener, total:', homeFeedStore.scrollToTopListeners.length + 1);
        homeFeedStore.scrollToTopListeners.push(callback);
        // Return unsubscribe function
        return () => {
            console.log('[SCROLL-TO-TOP] Unregistering listener');
            const index = homeFeedStore.scrollToTopListeners.indexOf(callback);
            if (index > -1) {
                homeFeedStore.scrollToTopListeners.splice(index, 1);
            }
        };
    },

    emitScrollToTop: () => {
        console.log('[SCROLL-TO-TOP] Emitting event to', homeFeedStore.scrollToTopListeners.length, 'listeners');
        homeFeedStore.scrollToTopListeners.forEach(callback => {
            console.log('[SCROLL-TO-TOP] Calling callback');
            callback();
        });
    },
};
