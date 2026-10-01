import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { mockDb } from "../mockDb";
import { homeFeedStore } from "../utils/homeFeedStore";
import { Bell, CircleUserRound, Clapperboard, House, SquarePlus, type LucideProps } from "lucide-react";

interface NavIconProps extends LucideProps {
    active?: boolean;
}

const HomeIcon = ({ active, ...props }: NavIconProps) => <House {...props} fill={active ? 'currentColor' : 'none'} strokeWidth={active ? 2.15 : 1.8} />;
const PopularIcon = ({ active, ...props }: NavIconProps) => <Clapperboard {...props} strokeWidth={active ? 2.35 : 1.8} />;
const CreateIcon = ({ active, ...props }: NavIconProps) => <SquarePlus {...props} strokeWidth={active ? 2.35 : 1.8} />;
const NotificationIcon = ({ active, ...props }: NavIconProps) => <Bell {...props} fill={active ? 'currentColor' : 'none'} strokeWidth={active ? 2.1 : 1.8} />;
const ProfileIcon = ({ active, ...props }: NavIconProps) => <CircleUserRound {...props} strokeWidth={active ? 2.35 : 1.8} />;

interface NavigationItem {
    path: string;
    icon: React.ComponentType<NavIconProps>;
    label: string;
    badge?: number;
}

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
        { path: "/popular", icon: PopularIcon, label: "Popular" },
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
                    const isCreate = item.path === '/compose';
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
                            className={`group relative flex h-16 min-h-11 min-w-11 flex-1 select-none flex-col items-center justify-center gap-1 leading-none outline-none transition-[color,transform] duration-150 ease-out active:scale-[0.92] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary lg:h-14 lg:w-14 lg:flex-none lg:gap-0 ${isActive ? "text-foreground" : "text-muted-foreground/70 hover:text-foreground"}`}
                            aria-label={accessibleLabel}
                            title={item.label}
                            aria-current={isActive ? "page" : undefined}
                            onClick={() => handleNavigation(item)}
                        >
                            <span className={`relative grid place-items-center transition-[background-color,color,transform,box-shadow] duration-150 ${isCreate ? 'h-10 w-11 rounded-xl bg-primary text-primary-foreground shadow-[0_8px_20px_color-mix(in_srgb,var(--primary)_22%,transparent)] group-hover:-translate-y-0.5' : 'h-8 w-10'} ${isActive ? 'scale-105' : 'group-hover:scale-105'} lg:h-9 lg:w-10 ${isCreate ? 'lg:rounded-xl' : ''}`}>
                                <Icon className="h-[1.5rem] w-[1.5rem]" active={isActive} aria-hidden="true" />
                                {!!item.badge && (
                                    <span
                                        className="absolute -right-1.5 -top-1 flex h-[1.05rem] min-w-[1.05rem] items-center justify-center rounded-full border-2 border-background bg-red-500 px-1 text-[9px] font-black leading-none text-white"
                                        aria-hidden="true"
                                    >
                                        {item.badge > 99 ? "99+" : item.badge}
                                    </span>
                                )}
                            </span>
                            <span className={`relative max-w-full truncate px-0.5 text-[10px] leading-none tracking-[-0.01em] transition-colors sm:text-[11px] lg:sr-only ${isActive ? 'font-extrabold text-foreground' : 'font-semibold'} ${isCreate ? 'font-extrabold text-primary' : ''}`}>
                                {item.label}
                            </span>
                        </button>
                    );
                })}
            </div>
        </nav>
    );
});
