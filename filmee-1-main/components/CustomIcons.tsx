import React from "react";

export interface IconProps {
    className?: string;
    active?: boolean;
}

interface IconFrameProps extends IconProps {
    children: React.ReactNode;
}

function IconFrame({ className, children }: IconFrameProps) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={className}
            aria-hidden="true"
            focusable="false"
        >
            {children}
        </svg>
    );
}

/** A compact set of geometric icons shared by Filmee's primary navigation. */
export const HomeIcon: React.FC<IconProps> = ({ className, active = false }) => (
    <IconFrame className={className}>
        <path
            d="M3.75 10.15 12 3.75l8.25 6.4v8.1a2 2 0 0 1-2 2H5.75a2 2 0 0 1-2-2v-8.1Z"
            fill={active ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
        />
        <path
            d="M9.25 20.25v-6.5h5.5v6.5"
            stroke={active ? "var(--background)" : "currentColor"}
            strokeWidth="1.75"
            strokeLinejoin="round"
        />
    </IconFrame>
);

export const NewsIcon: React.FC<IconProps> = ({ className, active = false }) => (
    <IconFrame className={className}>
        <path
            d="M5 3.75h11.25A2.75 2.75 0 0 1 19 6.5v13.75H6.75A2.75 2.75 0 0 1 4 17.5V4.75c0-.55.45-1 1-1Z"
            fill={active ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
        />
        <path
            d="M19 8.25h1v9.25a2.75 2.75 0 0 1-2.75 2.75H16.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
        />
        <path
            d="M7.75 8h7.5M7.75 11.75h7.5M7.75 15.5h4.5"
            stroke={active ? "var(--background)" : "currentColor"}
            strokeWidth="1.5"
            strokeLinecap="round"
        />
    </IconFrame>
);

export const VideoIcon: React.FC<IconProps> = ({ className, active = false }) => (
    <IconFrame className={className}>
        <rect
            x="3.25"
            y="4.25"
            width="17.5"
            height="15.5"
            rx="2.25"
            fill={active ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.75"
        />
        <path
            d="m10.25 8.75 5.25 3.25-5.25 3.25v-6.5Z"
            fill={active ? "var(--background)" : "none"}
            stroke={active ? "var(--background)" : "currentColor"}
            strokeWidth="1.5"
            strokeLinejoin="round"
        />
        <path
            d="M6.25 4.5v2M17.75 4.5v2M6.25 17.5v2M17.75 17.5v2"
            stroke={active ? "var(--background)" : "currentColor"}
            strokeWidth="1.4"
            strokeLinecap="round"
        />
    </IconFrame>
);

export const NotificationIcon: React.FC<IconProps> = ({ className, active = false }) => (
    <IconFrame className={className}>
        <path
            d="M5.25 16.5h13.5l-1.55-2.1V10a5.2 5.2 0 0 0-10.4 0v4.4l-1.55 2.1Z"
            fill={active ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path
            d="M9.5 19.25c.55.65 1.38 1 2.5 1s1.95-.35 2.5-1"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
        />
        {active && <circle cx="12" cy="10" r="1.2" fill="var(--background)" />}
    </IconFrame>
);

export const ProfileIcon: React.FC<IconProps> = ({ className, active = false }) => (
    <IconFrame className={className}>
        <circle
            cx="12"
            cy="8"
            r="3.75"
            fill={active ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.75"
        />
        <path
            d="M4.5 20.25c.45-4.05 3.25-6.25 7.5-6.25s7.05 2.2 7.5 6.25h-15Z"
            fill={active ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </IconFrame>
);

export const SearchIcon: React.FC<IconProps> = ({ className }) => (
    <IconFrame className={className}>
        <circle cx="10.75" cy="10.75" r="6.5" stroke="currentColor" strokeWidth="1.75" />
        <path d="m15.55 15.55 4.2 4.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        <path d="M8 8.25c.7-.65 1.55-1 2.55-1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </IconFrame>
);

/** A narrow cinema projector housing with the trophy's full-height silhouette. */
export const CinemaProjectorIcon: React.FC<IconProps> = ({ className }) => (
    <IconFrame className={className}>
        <g stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 2h11l3 3v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" />
            <circle cx="10" cy="10.5" r="3.25" />
            <path d="M15.5 8H17M15.5 11H17M15.5 14H17M7 20v2m10-2v2" />
        </g>
    </IconFrame>
);

export const CloseIcon: React.FC<IconProps> = ({ className }) => (
    <IconFrame className={className}>
        <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </IconFrame>
);

export const PersonIcon: React.FC<IconProps> = ({ className }) => (
    <IconFrame className={className}>
        <circle cx="12" cy="8.25" r="3.5" stroke="currentColor" strokeWidth="1.75" />
        <path d="M5 20c.55-3.85 3.15-5.9 7-5.9s6.45 2.05 7 5.9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </IconFrame>
);

export const PosterIcon: React.FC<IconProps> = ({ className }) => (
    <IconFrame className={className}>
        <rect x="5.25" y="3.25" width="13.5" height="17.5" rx="1.75" stroke="currentColor" strokeWidth="1.75" />
        <path d="m10 8.5 5 3.5-5 3.5v-7Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </IconFrame>
);
