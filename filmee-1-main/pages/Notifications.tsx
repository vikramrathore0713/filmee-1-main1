import React, { useEffect, useRef, useState } from "react";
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
            return <Heart className="h-3.5 w-3.5 fill-pink-400 text-pink-400" />;
        case 'comment':
            return <MessageCircle className="h-3.5 w-3.5 text-blue-400" />;
        case 'repost':
            return <Repeat2 className="h-3.5 w-3.5 text-emerald-400" />;
        case 'follow':
            return <UserPlus className="h-3.5 w-3.5 text-cyan-400" />;
        case 'mention':
            return <AtSign className="h-3.5 w-3.5 text-cyan-400" />;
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
    index: number;
    onOpenSender: (notification: Notification) => void;
    onOpenNotification: (notification: Notification) => void;
}

function NotificationRow({ notification, index, onOpenSender, onOpenNotification }: NotificationRowProps) {
    const presentation = getNotificationPresentation(notification);
    const preview = getPreviewText(notification);

    return (
        <motion.article
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(index, 8) * 0.025 }}
            className={`group flex items-stretch gap-1 px-2 py-2 sm:px-3 ${notification.read ? 'bg-card' : 'bg-primary/[0.045]'}`}
        >
            <button
                type="button"
                onClick={() => onOpenSender(notification)}
                className="relative z-10 self-start rounded-lg p-2 transition-[transform,background-color] ease-out [transition-duration:120ms] hover:bg-muted active:scale-[0.98]"
                aria-label={`Open ${notification.senderName}'s profile`}
            >
                <span className="relative block">
                    <span className="block h-12 w-12 overflow-hidden rounded-full border-2 border-border bg-muted transition-colors group-hover:border-cinema-cyan/35 sm:h-14 sm:w-14">
                        <ImageWithFallback
                            src={notification.senderAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(notification.senderName)}`}
                            alt=""
                            className="h-full w-full object-cover"
                        />
                    </span>
                    <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-popover" aria-hidden="true">
                        {getNotificationIcon(notification.type)}
                    </span>
                </span>
            </button>

            <button
                type="button"
                className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-2 py-3 text-left transition-[transform,background-color] ease-out [transition-duration:120ms] hover:bg-muted/70 active:scale-[0.995] sm:px-3"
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
                {!notification.read && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-cinema-cyan" aria-label="Unread" />}
            </button>
        </motion.article>
    );
}

export default function Notifications() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [loading, setLoading] = useState(true);
    const [visibleCount, setVisibleCount] = useState(NOTIFICATION_BATCH_SIZE);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [liveAnnouncement, setLiveAnnouncement] = useState('');
    const previousUnreadCount = useRef<number | null>(null);
    const markedInitialSnapshotRef = useRef(false);
    const pagedNotificationsRef = useRef<Notification[]>([]);

    useEffect(() => {
        let unsubscribe: (() => void) | undefined;
        let active = true;
        markedInitialSnapshotRef.current = false;
        pagedNotificationsRef.current = [];
        setVisibleCount(NOTIFICATION_BATCH_SIZE);
        setHasMore(false);
        setLoading(true);

        const subscribe = () => {
            if (!user) return;
            unsubscribe = mockDb.subscribeToNotifications(user.id, (nextNotifications) => {
                if (!active) return;

                const isInitialSnapshot = !markedInitialSnapshotRef.current;
                if (isInitialSnapshot) {
                    markedInitialSnapshotRef.current = true;
                    const hasUnread = nextNotifications.some(notification => !notification.read);
                    const canMarkRead = hasUnread && navigator.onLine;
                    setNotifications(canMarkRead
                        ? nextNotifications.map(notification => ({ ...notification, read: true }))
                        : nextNotifications);
                    setHasMore(nextNotifications.length === NOTIFICATION_BATCH_SIZE);

                    if (canMarkRead) {
                        window.dispatchEvent(new Event('filmee:notifications-read'));
                        void mockDb.markNotificationsAsRead(user.id).catch(error => {
                            console.error('[Notifications] Unable to mark notifications as read', error);
                        });
                    }
                } else {
                    setNotifications(mergeNotificationPages(nextNotifications, pagedNotificationsRef.current));
                    if (pagedNotificationsRef.current.length === 0) {
                        setHasMore(nextNotifications.length === NOTIFICATION_BATCH_SIZE);
                    }
                }
                setLoading(false);
            });
        };

        subscribe();

        return () => {
            active = false;
            unsubscribe?.();
        };
    }, [user]);

    const unreadCount = notifications.filter((notification) => !notification.read).length;

    useEffect(() => {
        if (loading) return;
        if (previousUnreadCount.current === null) {
            previousUnreadCount.current = unreadCount;
            return;
        }
        if (previousUnreadCount.current !== unreadCount) {
            setLiveAnnouncement(unreadCount === 0 ? 'All notifications are read.' : `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}.`);
            previousUnreadCount.current = unreadCount;
        }
    }, [loading, unreadCount]);

    const openSender = async (notification: Notification) => {
        if (notification.senderUsername) {
            navigate(`/profile/${notification.senderUsername}`);
            return;
        }
        if (!notification.senderId) return;

        try {
            const user = await mockDb.getUser(notification.senderId);
            if (user?.username) navigate(`/profile/${user.username}`);
        } catch (error) {
            console.error('Failed to open notification sender', error);
        }
    };

    const openNotification = (notification: Notification) => {
        const presentation = getNotificationPresentation(notification);
        if (presentation.destination === 'profile') {
            openSender(notification);
            return;
        }

        if (presentation.contentType === 'review' && notification.postId) {
            navigate(`/review/${encodeURIComponent(notification.postId)}`);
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
        if (visibleCount < notifications.length) {
            setVisibleCount((count) => Math.min(count + NOTIFICATION_BATCH_SIZE, notifications.length));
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
            const canMarkRead = navigator.onLine && page.notifications.some(notification => !notification.read);
            const loadedNotifications = canMarkRead
                ? page.notifications.map(notification => ({ ...notification, read: true }))
                : page.notifications;
            pagedNotificationsRef.current = mergeNotificationPages(pagedNotificationsRef.current, loadedNotifications);
            const merged = mergeNotificationPages(notifications, loadedNotifications);
            setNotifications(merged);
            setVisibleCount(merged.length);
            setHasMore(page.hasMore);

            if (canMarkRead) {
                window.dispatchEvent(new Event('filmee:notifications-read'));
                void mockDb.markNotificationsAsRead(user.id).catch(error => {
                    console.error('[Notifications] Unable to mark loaded notifications as read', error);
                });
            }
        } catch (error) {
            console.error('[Notifications] Unable to load older notifications', error);
        } finally {
            setLoadingMore(false);
        }
    };

    const visibleNotifications = notifications.slice(0, visibleCount);
    const newNotifications = visibleNotifications.filter((notification) => !notification.read);
    const earlierNotifications = visibleNotifications.filter((notification) => notification.read);
    const remainingCount = Math.max(0, notifications.length - visibleNotifications.length);

    const renderGroup = (title: string, items: Notification[]) => {
        if (items.length === 0) return null;
        const headingId = `notification-group-${title.toLowerCase()}`;

        return (
            <section aria-labelledby={headingId} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                    <h2 id={headingId} className="text-xs font-extrabold uppercase tracking-[0.14em] text-muted-foreground">{title}</h2>
                    <span className="text-xs font-semibold text-muted-foreground">{items.length}</span>
                </div>
                <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                    {items.map((notification, index) => (
                        <div key={notification.id}>
                            <NotificationRow
                                notification={notification}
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
            <GlassHeader />

            <main className="mx-auto max-w-6xl px-5 pb-10 pt-5 sm:px-8 sm:pt-7">
                <div className="mx-auto max-w-3xl">
                    <h1 className="sr-only">Notifications</h1>

                    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{liveAnnouncement}</div>

                    {loading ? (
                        <div className="overflow-hidden rounded-xl border border-border bg-card" aria-busy="true" aria-label="Loading notifications">
                            {[1, 2, 3, 4].map((item) => (
                                <div key={item} className="flex h-24 items-center gap-4 border-b border-border p-4 last:border-0">
                                    <div className="h-12 w-12 shrink-0 animate-pulse rounded-full bg-muted" />
                                    <div className="flex-1 space-y-2"><div className="h-4 w-2/3 animate-pulse rounded-full bg-muted" /><div className="h-3 w-1/3 animate-pulse rounded-full bg-muted" /></div>
                                </div>
                            ))}
                        </div>
                    ) : notifications.length > 0 ? (
                        <div className="space-y-7">
                            {renderGroup('New', newNotifications)}
                            {renderGroup('Earlier', earlierNotifications)}
                            {(remainingCount > 0 || hasMore) && (
                                <div className="flex justify-center pt-1">
                                    <button
                                        type="button"
                                        onClick={loadMoreNotifications}
                                        disabled={loadingMore}
                                        className="min-h-11 rounded-xl border border-border bg-card px-5 text-sm font-bold text-foreground transition-[transform,background-color] ease-out [transition-duration:120ms] hover:bg-muted active:scale-[0.98]"
                                    >
                                        {loadingMore
                                            ? 'Loading notifications...'
                                            : `Show ${remainingCount > 0 ? Math.min(NOTIFICATION_BATCH_SIZE, remainingCount) : NOTIFICATION_BATCH_SIZE} more`}
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : (
                        <motion.section
                            initial={{ opacity: 0, y: 10 }}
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
