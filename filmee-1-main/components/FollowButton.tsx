import React from 'react';
import { UserPlus, UserCheck } from 'lucide-react';
import { motion } from 'framer-motion';

interface FollowButtonProps {
    isFollowing?: boolean;
    onClick?: () => void;
}

export function FollowButton({ isFollowing = false, onClick }: FollowButtonProps) {
    return (
        <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            onClick={onClick}
            aria-pressed={isFollowing}
            aria-label={isFollowing ? 'Unfollow this member' : 'Follow this member'}
            className={`pressable flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-extrabold shadow-sm backdrop-blur-xl ${isFollowing
                ? 'border-primary/25 bg-primary/12 text-primary hover:bg-primary/18'
                : 'border-border bg-surface/70 text-foreground hover:border-primary/25 hover:bg-muted'
                }`}
        >
            {isFollowing ? <UserCheck className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            <span>{isFollowing ? 'Following' : 'Follow'}</span>
        </motion.button>
    );
}
