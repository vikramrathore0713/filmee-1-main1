import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
    HomeIcon,
    IconProps,
    NotificationIcon,
    ProfileIcon,
    VideoIcon,
} from "./CustomIcons";
import { mockDb } from "../mockDb";
import { homeFeedStore } from "../utils/homeFeedStore";
import { Plus } from "lucide-react";

interface NavigationItem {
    path: string;
    icon: React.ComponentType<IconProps>;
    label: string;
    badge?: number;
}

const CreateIcon = ({ className }: IconProps) => <Plus className={className} strokeWidth={2.5} />;

export const LiquidNavigation = React.memo(function LiquidNavigation() {
    const location = useLocation();
    const navigate = useNavigate();
    const [unreadCount, setUnreadCount] = useState(0);

    useEffect(() => {
        let disposed = false;
        let unsubscribe: (() => void) | undefined;

        const subscribe = async () => {
            try {
                const user = await mockDb.getMe();
                if (!user || disposed) return;

                unsubscribe = mockDb.subscribeToUnreadNotificationCount(user.id, (count) => {
                    if (!disposed) {
                        setUnreadCount(count);
                    }
                });
            } catch (error) {
                console.error("[Navigation] Unable to subscribe to notifications", error);
            }
        };

        void subscribe();

        return () => {
            disposed = true;
            unsubscribe?.();
        };
    }, []);

    useEffect(() => {
        const handleNotificationsRead = () => setUnreadCount(0);
        window.addEventListener('filmee:notifications-read', handleNotificationsRead);
        return () => window.removeEventListener('filmee:notifications-read', handleNotificationsRead);
    }, []);

    const navItems = useMemo<NavigationItem[]>(() => [
        { path: "/home", icon: HomeIcon, label: "Home" },
        { path: "/popular", icon: VideoIcon, label: "Popular" },
        { path: "/compose", icon: CreateIcon, label: "Create" },
        { path: "/notifications", icon: NotificationIcon, label: "Notifications", badge: unreadCount },
        { path: "/profile", icon: ProfileIcon, label: "Profile" },
    ], [unreadCount]);

    const handleNavigation = (item: NavigationItem) => {
        const isOnHome = location.pathname === "/home" || location.pathname === "/";

        if (item.path === "/home" && isOnHome) {
            homeFeedStore.emitScrollToTop();
            return;
        }

        navigate(item.path);
    };

    return (
        <nav
            aria-label="Primary navigation"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-[var(--z-navigation)] text-foreground lg:inset-y-0 lg:left-0 lg:right-auto lg:w-[var(--app-navigation-width)]"
        >
            <div className="pointer-events-auto flex min-h-[var(--app-navigation-inset)] w-full items-center border-t border-border/80 bg-background/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:h-full lg:min-h-0 lg:flex-col lg:justify-center lg:gap-1 lg:border-r lg:border-t-0 lg:bg-background lg:px-2 lg:pb-0 lg:backdrop-blur-none">
                <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                    {unreadCount > 0
                        ? `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}`
                        : "No unread notifications"}
                </span>
                {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.path === '/profile'
                        ? location.pathname === '/profile' || location.pathname.startsWith('/profile/')
                        : location.pathname === item.path || (item.path === "/home" && location.pathname === "/");
                    const accessibleLabel = item.badge
                        ? `${item.label}, ${item.badge} unread notification${item.badge === 1 ? "" : "s"}`
                        : item.label;

                    return (
                        <button
                            key={item.path}
                            type="button"
                            data-home-tour-anchor={item.path === '/popular' ? 'popular' : item.path === '/home' ? 'home' : undefined}
                            className={`group relative flex h-16 min-h-11 min-w-11 flex-1 select-none flex-col items-center justify-center gap-1 leading-none outline-none transition-[color,transform] duration-150 ease-out active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary lg:h-14 lg:w-14 lg:flex-none lg:gap-0 ${isActive ? "text-primary" : "text-muted-foreground/80 hover:text-foreground"}`}
                            aria-label={accessibleLabel}
                            title={item.label}
                            aria-current={isActive ? "page" : undefined}
                            onClick={() => handleNavigation(item)}
                        >
                            {isActive && (
                                <span
                                    className="absolute top-0 h-0.5 w-8 rounded-b-full bg-primary lg:left-0 lg:top-1/2 lg:h-8 lg:w-0.5 lg:-translate-y-1/2 lg:rounded-r-full"
                                    aria-hidden="true"
                                />
                            )}
                            <span className={`relative grid h-8 w-10 place-items-center transition-colors ${item.path === '/compose' ? 'text-primary' : ''} lg:h-9 lg:w-10`}>
                                <Icon className="h-[1.42rem] w-[1.42rem]" active={isActive} />
                                {!!item.badge && (
                                    <span
                                        className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-background bg-red-500 px-1 text-[9px] font-extrabold leading-none text-white"
                                        aria-hidden="true"
                                    >
                                        {item.badge > 99 ? "99+" : item.badge}
                                    </span>
                                )}
                            </span>
                            <span className="max-w-full truncate px-0.5 text-[10px] font-semibold leading-none tracking-[-0.01em] sm:text-[11px] lg:sr-only">
                                {item.label}
                            </span>
                        </button>
                    );
                })}
            </div>
        </nav>
    );
});
