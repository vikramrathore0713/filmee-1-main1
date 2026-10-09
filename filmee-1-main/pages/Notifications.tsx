import { useOpenReview } from '../components/ReviewNavigation';
import { useRouteVisible, useRouteVisibleRef } from '../components/RouteVisibility';
import { useNetworkRevalidation } from '../hooks/useNetworkRevalidation';
import React, { useEffect, useRef, useState } from "react";
import { useNotificationSenders } from '../hooks/useNotificationSenders';
import { useNavigate } from "react-router-dom";
import { AtSign, Bell, Heart, MessageCircle, Repeat2, UserPlus } from "lucide-react";
import { motion } from "framer-motion";
import { GlassHeader } from "../components/GlassHeader";
import { ImageWithFallback } from "../components/ImageWithFallback";
import { mockDb } from "../mockDb";
import { Notification } from "../types";
import { formatRelativeTime } from "../utils/dateUtils";
import { getNotificationPresentation } from "../utils/notificationPresentation";
import { useAuth } from "../components/AuthProvider";

const NOTIFICATION_BATCH_SIZE = 30;

const mergeNotificationPages = (current: Notification[], incoming: Notification[]): Notification[] => Array.from(
    new Map([...current, ...incoming].map((notification) => [notification.id, notification])).values(),
).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));

const getNotificationIcon = (type: Notification['type']) => {
    switch (type) {
        case 'like':
            return <Heart className="h-3.5 w-3.5 fill-current" />;
        case 'comment':
            return <MessageCircle className="h-3.5 w-3.5" />;
        case 'repost':
            return <Repeat2 className="h-3.5 w-3.5" />;
        case 'follow':
            return <UserPlus className="h-3.5 w-3.5" />;
        case 'mention':
            return <AtSign className="h-3.5 w-3.5" />;
    }
};

const getPreviewText = (notification: Notification): string | null => {
    const preview = notification.postText?.trim();
    if (!preview) return null;
    if (/^(liked|reposted|replied|started following|mentioned)\b/i.test(preview)) return null;
    return preview;
};

interface NotificationRowProps {
    notification: Notification;
    isNew: boolean;
    index: number;
    onOpenSender: (notification: Notification) => void;
    onOpenNotification: (notification: Notification) => void;
}

function NotificationRow({ notification, isNew, index, onOpenSender, onOpenNotification }: NotificationRowProps) {
    const presentation = getNotificationPresentation(notification);
    const preview = getPreviewText(notification);

    return (
        <motion.article
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(index, 8) * 0.025 }}
            className={`group relative flex items-stretch gap-1 border-b border-border/60 px-0 py-1.5 sm:px-1 ${isNew ? 'bg-foreground/[0.025]' : 'bg-transparent'}`}
        >
            <button
                type="button"
                onClick={() => onOpenSender(notification)}
                className="relative z-10 self-start rounded-xl p-2 transition-[transform,background-color] ease-out [transition-duration:120ms] hover:bg-muted active:scale-[0.98]"
                aria-label={`Open ${notification.senderName}'s profile`}
            >
                <span className="relative block">
                    <span className="block h-11 w-11 overflow-hidden rounded-full border border-border bg-muted transition-colors group-hover:border-primary/35">
                        <ImageWithFallback
                            src={notification.senderAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(notification.senderName)}`}
                            alt=""
                            className="h-full w-full object-cover"
                        />
                    </span>
                    <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-background bg-foreground text-background" aria-hidden="true">
                        {getNotificationIcon(notification.type)}
                    </span>
                </span>
            </button>

            <button
                type="button"
                className="flex min-h-[60px] min-w-0 flex-1 items-start gap-3 rounded-xl px-2 py-2.5 text-left transition-[transform,background-color] ease-out [transition-duration:120ms] hover:bg-muted/55 active:scale-[0.995] sm:px-3"
                onClick={() => onOpenNotification(notification)}
                aria-label={`${notification.senderName} ${presentation.actionText}`}
            >
                <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-5 text-foreground sm:text-[15px]">
                        <strong className="font-extrabold">{notification.senderName}</strong>
                        <span className="ml-1 text-muted-foreground">{presentation.actionText}</span>
                    </span>
                    {preview && <span className="mt-1.5 block line-clamp-2 text-sm leading-5 text-foreground/75">“{preview}”</span>}
                    <span className="mt-2 block text-xs font-medium text-muted-foreground">{formatRelativeTime(notification.createdAt)}</span>
                </span>
                {isNew && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-foreground" aria-label="New" />}
            </button>
        </motion.article>
    );
}

export default function Notifications() {
    const navigate = useNavigate();
    const openReviewPage = useOpenReview();
    const { user } = useAuth();
    const routeVisible = useRouteVisible();
    const routeVisibleRef = useRouteVisibleRef();
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [loading, setLoading] = useState(true);
    const [visibleCount, setVisibleCount] = useState(NOTIFICATION_BATCH_SIZE);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [initialLoadError, setInitialLoadError] = useState<string | null>(null);
    const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
    const [markReadError, setMarkReadError] = useState<string | null>(null);
    const [markingRead, setMarkingRead] = useState(false);
    const [subscriptionAttempt, setSubscriptionAttempt] = useState(0);
    useNetworkRevalidation(() => setSubscriptionAttempt(attempt => attempt + 1));
    const subscriptionAccount = useRef<string | undefined>(undefined);
    const [newNotificationIds, setNewNotificationIds] = useState<Set<string>>(() => new Set());
    const [liveAnnouncement, setLiveAnnouncement] = useState('');
    const previousNewCount = useRef<number | null>(null);
    const markedInitialSnapshotRef = useRef(false);
    const pagedNotificationsRef = useRef<Notification[]>([]);
    const markReadAttemptRef = useRef(0);
    const markReadPendingRef = useRef(false);
    const unreadQueueRef = useRef(new Map<string, Notification>());
    const acknowledgedReadIdsRef = useRef(new Set<string>());
    const notificationsRef = useRef(notifications);
    notificationsRef.current = notifications;

    const markNotificationsRead = async (userId: string, items: readonly Notification[]) => {
        if (!routeVisibleRef.current) return;
        items.forEach(notification => {
            if (notification.recipientId === userId && !notification.read && !acknowledgedReadIdsRef.current.has(notification.id)) {
                unreadQueueRef.current.set(notification.id, notification);
            }
        });
        if (markReadPendingRef.current || unreadQueueRef.current.size === 0 || !navigator.onLine) return;
        const attempt = ++markReadAttemptRef.current;
        markReadPendingRef.current = true;
        setMarkingRead(true);
        setMarkReadError(null);

        try {
            while (unreadQueueRef.current.size > 0 && routeVisibleRef.current) {
                const pending = [...unreadQueueRef.current.values()].slice(0, NOTIFICATION_BATCH_SIZE);
                try {
                    await mockDb.markNotificationsAsRead(userId, pending);
                } catch (error) {
                    const code = (error as { code?: string }).code;
                    if (!['unavailable', 'deadline-exceeded', 'aborted'].includes(code ?? '') || !navigator.onLine) throw error;
                    // Brief network interruptions recover without flashing an
                    // error banner or requiring the member to press Retry.
                    await new Promise(resolve => window.setTimeout(resolve, 1000));
                    if (attempt !== markReadAttemptRef.current) return;
                    await mockDb.markNotificationsAsRead(userId, pending);
                }
                if (attempt !== markReadAttemptRef.current) return;
                pending.forEach(notification => {
                    acknowledgedReadIdsRef.current.add(notification.id);
                    unreadQueueRef.current.delete(notification.id);
                });
            }
            window.dispatchEvent(new Event('filmee:notifications-read'));
        } catch (error) {
            if (attempt !== markReadAttemptRef.current) return;
            console.error('[Notifications] Unable to mark notifications as read', error);
            setMarkReadError('We could not update your unread status.');
        } finally {
            if (attempt === markReadAttemptRef.current) {
                markReadPendingRef.current = false;
                setMarkingRead(false);
            }
        }
    };

    useEffect(() => {
        if (routeVisible && user) void markNotificationsRead(user.id, notificationsRef.current);
    }, [routeVisible, user?.id]);

    useEffect(() => () => {
        markReadAttemptRef.current += 1;
        markReadPendingRef.current = false;
    }, []);

    useEffect(() => {
        const retryOnReconnect = () => {
            if (user) void markNotificationsRead(user.id, notificationsRef.current);
        };
        window.addEventListener('online', retryOnReconnect);
        return () => window.removeEventListener('online', retryOnReconnect);
    }, [user?.id]);

    useEffect(() => {
        let unsubscribe: (() => void) | undefined;
        let active = true;
        let receivedInitialSnapshot = false;
        let initialSnapshotTimeout: number | undefined;
        markedInitialSnapshotRef.current = false;
        unreadQueueRef.current.clear();
        acknowledgedReadIdsRef.current.clear();
        const accountChanged = subscriptionAccount.current !== user?.id;
        subscriptionAccount.current = user?.id;
        if (accountChanged) {
            pagedNotificationsRef.current = [];
            previousNewCount.current = null;
            setVisibleCount(NOTIFICATION_BATCH_SIZE);
            setHasMore(false);
            setNotifications([]);
            setNewNotificationIds(new Set());
        }
        setInitialLoadError(null);
        setLoadMoreError(null);
        setMarkReadError(null);
        setMarkingRead(false);
        setLoading(accountChanged || notificationsRef.current.length === 0);

        const subscribe = () => {
            if (!user) {
                setLoading(false);
                return;
            }

            initialSnapshotTimeout = window.setTimeout(() => {
                if (!active || receivedInitialSnapshot) return;
                unsubscribe?.();
                setInitialLoadError('Notifications are taking longer than expected to load.');
                setLoading(false);
            }, 12_000);

            try {
                unsubscribe = mockDb.subscribeToNotifications(user.id, (nextNotifications) => {
                    if (!active) return;

                    if (!receivedInitialSnapshot) {
                        receivedInitialSnapshot = true;
                        window.clearTimeout(initialSnapshotTimeout);
                        setInitialLoadError(null);
                    }

                    const incomingNewIds = nextNotifications
                        .filter(notification => !notification.read)
                        .map(notification => notification.id);
                    if (incomingNewIds.length > 0) {
                        setNewNotificationIds(current => new Set([...current, ...incomingNewIds]));
                    }

                    const isInitialSnapshot = !markedInitialSnapshotRef.current;
                    if (isInitialSnapshot) {
                        markedInitialSnapshotRef.current = true;
                        setNotifications(mergeNotificationPages(nextNotifications, pagedNotificationsRef.current));
                        if (pagedNotificationsRef.current.length === 0) setHasMore(nextNotifications.length === NOTIFICATION_BATCH_SIZE);
                    } else {
                        setNotifications(mergeNotificationPages(nextNotifications, pagedNotificationsRef.current));
                        if (pagedNotificationsRef.current.length === 0) {
                            setHasMore(nextNotifications.length === NOTIFICATION_BATCH_SIZE);
                        }
                    }
                    void markNotificationsRead(user.id, nextNotifications);
                    setLoading(false);
                });
            } catch (error) {
                window.clearTimeout(initialSnapshotTimeout);
                console.error('[Notifications] Unable to subscribe to notifications', error);
                setInitialLoadError('Notifications could not be loaded right now.');
                setLoading(false);
            }
        };

        subscribe();

        return () => {
            active = false;
            markReadAttemptRef.current += 1;
            markReadPendingRef.current = false;
            window.clearTimeout(initialSnapshotTimeout);
            unsubscribe?.();
        };
    }, [user?.id, subscriptionAttempt]);

    const activeNotifications = useNotificationSenders(notifications);
    const newCount = activeNotifications.filter((notification) => newNotificationIds.has(notification.id)).length;

    useEffect(() => {
        if (loading || !routeVisible) return;
        if (previousNewCount.current === null) {
            previousNewCount.current = newCount;
            return;
        }
        if (previousNewCount.current !== newCount) {
            setLiveAnnouncement(newCount === 0 ? 'No new notifications.' : `${newCount} new notification${newCount === 1 ? '' : 's'}.`);
            previousNewCount.current = newCount;
        }
    }, [loading, newCount, routeVisible]);

    const openSender = (notification: Notification) => {
        if (notification.senderId) {
            navigate(`/user/${encodeURIComponent(notification.senderId)}`);
        } else if (notification.senderUsername) {
            // Legacy rows without an account ID can still open their stored handle.
            navigate(`/profile/${encodeURIComponent(notification.senderUsername)}`);
        }
    };

    const openNotification = (notification: Notification) => {
        const presentation = getNotificationPresentation(notification);
        if (presentation.destination === 'profile') {
            openSender(notification);
            return;
        }

        if (presentation.contentType === 'review' && notification.postId) {
            openReviewPage(notification.postId);
            return;
        }

        navigate('/home', {
            state: {
                openPostId: notification.postId,
                openPostType: presentation.contentType,
            },
        });
    };

    const loadMoreNotifications = async () => {
        if (!user || loadingMore) return;
        setLoadMoreError(null);
        if (visibleCount < activeNotifications.length) {
            setVisibleCount((count) => Math.min(count + NOTIFICATION_BATCH_SIZE, activeNotifications.length));
            return;
        }
        if (!hasMore) return;

        const oldest = notifications.at(-1);
        if (!oldest) return;
        setLoadingMore(true);
        try {
            const page = await mockDb.getNotificationsPage(user.id, {
                id: oldest.id,
                createdAt: oldest.createdAt,
            });
            const loadedNotifications = page.notifications;
            const loadedNewIds = loadedNotifications
                .filter(notification => !notification.read)
                .map(notification => notification.id);
            if (loadedNewIds.length > 0) {
                setNewNotificationIds(current => new Set([...current, ...loadedNewIds]));
            }
            pagedNotificationsRef.current = mergeNotificationPages(pagedNotificationsRef.current, loadedNotifications);
            const merged = mergeNotificationPages(notifications, loadedNotifications);
            setNotifications(merged);
            setVisibleCount(merged.length);
            setHasMore(page.hasMore);

            void markNotificationsRead(user.id, loadedNotifications);
        } catch (error) {
            console.error('[Notifications] Unable to load older notifications', error);
            setLoadMoreError('Older notifications could not be loaded.');
        } finally {
            setLoadingMore(false);
        }
    };

    const visibleNotifications = activeNotifications.slice(0, visibleCount);
    const newNotifications = visibleNotifications.filter((notification) => newNotificationIds.has(notification.id));
    const earlierNotifications = visibleNotifications.filter((notification) => !newNotificationIds.has(notification.id));
    const remainingCount = Math.max(0, activeNotifications.length - visibleNotifications.length);

    const renderGroup = (title: string, items: Notification[]) => {
        if (items.length === 0) return null;
        const headingId = `notification-group-${title.toLowerCase()}`;

        return (
            <section aria-labelledby={headingId} className="space-y-2">
                <div className="flex items-center justify-between px-1">
                    <h2 id={headingId} className="text-xs font-extrabold uppercase tracking-[0.14em] text-muted-foreground">{title}</h2>
                    <span className="text-xs font-semibold text-muted-foreground">{items.length}</span>
                </div>
                <div className="divide-y divide-border/75 border-y border-border/75">
                    {items.map((notification, index) => (
                        <div key={notification.id}>
                            <NotificationRow
                                notification={notification}
                                isNew={newNotificationIds.has(notification.id)}
                                index={index}
                                onOpenSender={openSender}
                                onOpenNotification={openNotification}
                            />
                        </div>
                    ))}
                </div>
            </section>
        );
    };

    return (
        <div className="app-content-inset min-h-[100dvh] bg-background text-foreground">
            <GlassHeader pageTitle="Notifications" />

            <main className="mx-auto max-w-6xl px-5 pb-10 pt-6 sm:px-8 sm:pt-8">
                <div className="mx-auto max-w-3xl">
                    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{liveAnnouncement}</div>

                    {initialLoadError ? (
                        <section
                            className="flex min-h-72 items-center justify-center rounded-xl border border-border bg-card p-8 text-center"
                            role="alert"
                        >
                            <div>
                                <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
                                    <Bell className="h-7 w-7" aria-hidden="true" />
                                </span>
                                <h2 className="text-xl font-bold">Notifications unavailable</h2>
                                <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">{initialLoadError}</p>
                                <button
                                    type="button"
                                    onClick={() => setSubscriptionAttempt(attempt => attempt + 1)}
                                    className="mt-5 min-h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
                                >
                                    Try again
                                </button>
                            </div>
                        </section>
                    ) : loading ? (
                        <div className="overflow-hidden rounded-xl border border-border bg-card" aria-busy="true" aria-label="Loading notifications">
                            {[1, 2, 3, 4].map((item) => (
                                <div key={item} className="flex h-24 items-center gap-4 border-b border-border p-4 last:border-0">
                                    <div className="h-12 w-12 shrink-0 animate-pulse rounded-full bg-muted" />
                                    <div className="flex-1 space-y-2"><div className="h-4 w-2/3 animate-pulse rounded-full bg-muted" /><div className="h-3 w-1/3 animate-pulse rounded-full bg-muted" /></div>
                                </div>
                            ))}
                        </div>
                    ) : activeNotifications.length > 0 || hasMore ? (
                        <div className="space-y-7">
                            {markReadError && (
                                <div className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between" role="alert">
                                    <p className="text-sm font-semibold text-foreground">{markReadError}</p>
                                    <button
                                        type="button"
                                        onClick={() => user && void markNotificationsRead(user.id, notifications)}
                                        disabled={markingRead}
                                        aria-busy={markingRead}
                                        className="min-h-11 shrink-0 rounded-xl border border-border bg-card px-4 text-sm font-bold text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                        {markingRead ? 'Retrying...' : 'Retry unread update'}
                                    </button>
                                </div>
                            )}
                            {visibleNotifications.length === 0 && <p className="text-center text-sm text-muted-foreground">No notifications to show.</p>}
                            {renderGroup('New', newNotifications)}
                            {renderGroup('Earlier', earlierNotifications)}
                            {(remainingCount > 0 || hasMore) && (
                                <div className="flex flex-col items-center gap-3 pt-1">
                                    {loadMoreError && (
                                        <p id="notification-load-more-error" className="text-center text-sm font-semibold text-red-500" role="alert">
                                            {loadMoreError}
                                        </p>
                                    )}
                                    <button
                                        type="button"
                                        onClick={loadMoreNotifications}
                                        disabled={loadingMore}
                                        aria-busy={loadingMore}
                                        aria-describedby={loadMoreError ? 'notification-load-more-error' : undefined}
                                        className="min-h-11 rounded-xl border border-border bg-card px-5 text-sm font-bold text-foreground transition-[transform,background-color] ease-out [transition-duration:120ms] hover:bg-muted active:scale-[0.98]"
                                    >
                                        {loadingMore
                                            ? 'Loading notifications...'
                                            : loadMoreError
                                                ? 'Try loading again'
                                                : `Show ${remainingCount > 0 ? Math.min(NOTIFICATION_BATCH_SIZE, remainingCount) : NOTIFICATION_BATCH_SIZE} more`}
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : (
                        <motion.section
                            initial={false}
                            animate={{ opacity: 1, y: 0 }}
                            className="flex min-h-72 items-center justify-center rounded-xl border border-border bg-card p-8 text-center"
                        >
                            <div>
                                <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
                                    <Bell className="h-7 w-7" />
                                </span>
                                <h2 className="text-xl font-bold">No notifications</h2>
                                <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">When someone likes, replies, reposts, mentions, or follows you, it will appear here.</p>
                            </div>
                        </motion.section>
                    )}
                </div>
            </main>
        </div>
    );
}
