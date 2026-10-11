import React, { useId } from 'react';
import { getVerificationBadgeType } from '../utils/verificationPolicy';

interface VerificationBadgeProps {
    userId?: string | null;
    username?: string | null;
    size?: number;
    className?: string;
}

/** Only the two approved FILMEE accounts display a blue verification check. */
export function VerificationBadge({ userId, username, size = 16, className = '' }: VerificationBadgeProps) {
    const gradientId = `verified-${useId()}`;
    if (!getVerificationBadgeType(userId, username)) return null;

    return (
        <span
            className={`inline-flex shrink-0 items-center justify-center ${className}`}
            title="Verified"
            role="img"
            aria-label="Verified account"
            style={{ width: size, height: size }}
        >
            <svg
                viewBox="0 0 24 24"
                width={size}
                height={size}
                className="drop-shadow-sm"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
            >
                <defs>
                    <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#3B82F6" />
                        <stop offset="25%" stopColor="#60A5FA" />
                        <stop offset="50%" stopColor="#93C5FD" />
                        <stop offset="75%" stopColor="#3B82F6" />
                        <stop offset="100%" stopColor="#1D4ED8" />
                    </linearGradient>
                </defs>
                <path
                    d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.02-3.01-1.09-4.12-1.1-1.1-2.73-1.55-4.12-1.09C14.17 2.13 12.93 1.25 11.5 1.25c-1.43 0-2.67.88-3.34 2.19-1.39-.46-3.01-.02-4.12 1.09-1.1 1.1-1.55 2.73-1.09 4.12C2.13 9.33 1.25 10.57 1.25 12c0 1.43.88 2.67 2.19 3.34-.46 1.39-.02 3.01 1.09 4.12 1.1 1.1 2.73 1.55 4.12 1.09.67 1.31 1.91 2.19 3.34 2.19 1.43 0 2.67-.88 3.34-2.19 1.39.46 3.01.02 4.12-1.09 1.1-1.1 1.55-2.73 1.09-4.12C21.37 14.67 22.25 13.43 22.25 12z"
                    fill={`url(#${gradientId})`}
                />
                <path
                    d="M10.125 15.75L6.625 12.25L7.875 11L10.125 13.25L16.125 7.25L17.375 8.5L10.125 15.75Z"
                    fill="#FFFFFF"
                    style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.1))' }}
                />
            </svg>
        </span>
    );
}
