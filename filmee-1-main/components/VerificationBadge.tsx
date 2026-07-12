import React, { useMemo } from 'react';
import { Check } from 'lucide-react';
import { getBadgeInfo } from '../utils/badgeUtils';

interface VerificationBadgeProps {
    reviewCount?: number;
    type?: 'bronze' | 'silver' | 'blue' | 'gold';
    size?: number;
    className?: string;
}

/**
 * Verification badge component that displays a colored checkmark inside a rosette/seal shape
 * Can be controlled via explicit 'type' prop or automatic 'reviewCount'
 */
export function VerificationBadge({ reviewCount, type, size = 16, className = '' }: VerificationBadgeProps) {
    const badgeInfo = useMemo(() => {
        if (type) {
            switch (type) {
                case 'bronze':
                    return {
                        stops: [
                            { offset: '0%', color: '#CD7F32' },
                            { offset: '25%', color: '#C87533' },
                            { offset: '50%', color: '#E9AB7C' },
                            { offset: '75%', color: '#CD7F32' },
                            { offset: '100%', color: '#9A5F28' }
                        ],
                        checkColor: '#FFFFFF',
                        label: 'Bronze'
                    };
                case 'silver':
                    return {
                        stops: [
                            { offset: '0%', color: '#E8E8E8' },
                            { offset: '25%', color: '#C0C0C0' },
                            { offset: '50%', color: '#F5F5F5' },
                            { offset: '75%', color: '#C0C0C0' },
                            { offset: '100%', color: '#A8A8A8' }
                        ],
                        checkColor: '#1a1a1a',
                        label: 'Silver'
                    };
                case 'gold':
                    return {
                        stops: [
                            { offset: '0%', color: '#FFD700' },
                            { offset: '25%', color: '#FFED4E' },
                            { offset: '50%', color: '#FFF9C4' },
                            { offset: '75%', color: '#FFD700' },
                            { offset: '100%', color: '#DAA520' }
                        ],
                        checkColor: '#FFFFFF',
                        label: 'Gold'
                    };
                case 'blue':
                    return {
                        stops: [
                            { offset: '0%', color: '#3B82F6' },
                            { offset: '25%', color: '#60A5FA' },
                            { offset: '50%', color: '#93C5FD' },
                            { offset: '75%', color: '#3B82F6' },
                            { offset: '100%', color: '#1D4ED8' }
                        ],
                        checkColor: '#FFFFFF',
                        label: 'Verified'
                    };
            }
        } else if (reviewCount !== undefined) {
            // Map the gradient string from utils to stops if needed, or just hardcode the mapping here for consistency
            // Since getBadgeInfo returns a CSS gradient string, we'll just re-implement the logic here to get SVG stops
            // This duplicates logic slightly but ensures the SVG renders correctly without complex parsing
            if (reviewCount >= 100) return {
                stops: [
                    { offset: '0%', color: '#FFD700' },
                    { offset: '25%', color: '#FFED4E' },
                    { offset: '50%', color: '#FFF9C4' },
                    { offset: '75%', color: '#FFD700' },
                    { offset: '100%', color: '#DAA520' }
                ],
                checkColor: '#FFFFFF',
                label: 'Seasoned'
            };
            if (reviewCount >= 50) return {
                stops: [
                    { offset: '0%', color: '#E8E8E8' },
                    { offset: '25%', color: '#C0C0C0' },
                    { offset: '50%', color: '#F5F5F5' },
                    { offset: '75%', color: '#C0C0C0' },
                    { offset: '100%', color: '#A8A8A8' }
                ],
                checkColor: '#1a1a1a',
                label: 'Movie Buff'
            };
            if (reviewCount >= 10) return {
                stops: [
                    { offset: '0%', color: '#CD7F32' },
                    { offset: '25%', color: '#C87533' },
                    { offset: '50%', color: '#E9AB7C' },
                    { offset: '75%', color: '#CD7F32' },
                    { offset: '100%', color: '#9A5F28' }
                ],
                checkColor: '#FFFFFF',
                label: 'Beginner'
            };
        }
        return null;
    }, [reviewCount, type]);

    if (!badgeInfo) return null;

    // Generate a unique ID for the gradient to avoid conflicts
    const gradientId = `badge-gradient-${type || reviewCount}-${Math.random().toString(36).substr(2, 9)}`;

    return (
        <div
            className={`inline-flex items-center justify-center ${className}`}
            title={`${badgeInfo.label}${reviewCount !== undefined ? ` (${reviewCount} reviews)` : ''}`}
            style={{ width: size, height: size }}
        >
            <svg
                viewBox="0 0 24 24"
                width={size}
                height={size}
                className="drop-shadow-sm"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
            >
                <defs>
                    <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                        {badgeInfo.stops.map((stop, i) => (
                            <stop key={i} offset={stop.offset} stopColor={stop.color} />
                        ))}
                    </linearGradient>
                </defs>
                <path
                    d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.02-3.01-1.09-4.12-1.1-1.1-2.73-1.55-4.12-1.09C14.17 2.13 12.93 1.25 11.5 1.25c-1.43 0-2.67.88-3.34 2.19-1.39-.46-3.01-.02-4.12 1.09-1.1 1.1-1.55 2.73-1.09 4.12C2.13 9.33 1.25 10.57 1.25 12c0 1.43.88 2.67 2.19 3.34-.46 1.39-.02 3.01 1.09 4.12 1.1 1.1 2.73 1.55 4.12 1.09.67 1.31 1.91 2.19 3.34 2.19 1.43 0 2.67-.88 3.34-2.19 1.39.46 3.01.02 4.12-1.09 1.1-1.1 1.55-2.73 1.09-4.12C21.37 14.67 22.25 13.43 22.25 12z"
                    fill={`url(#${gradientId})`}
                />
                <path
                    d="M10.125 15.75L6.625 12.25L7.875 11L10.125 13.25L16.125 7.25L17.375 8.5L10.125 15.75Z"
                    fill={badgeInfo.checkColor}
                    style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.1))' }}
                />
            </svg>
        </div>
    );
}
