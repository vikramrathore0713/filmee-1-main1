import React, { useRef, useState } from 'react';
import { LoaderCircle, UserPlus, UserCheck } from 'lucide-react';
import { motion } from 'framer-motion';

interface FollowButtonProps {
    isFollowing?: boolean;
    onClick?: () => void | Promise<void>;
}

export function FollowButton({ isFollowing = false, onClick }: FollowButtonProps) {
    const [isPending, setIsPending] = useState(false);
    const pendingRef = useRef(false);

    const handleClick = async () => {
        if (!onClick || pendingRef.current) return;

        pendingRef.current = true;
        setIsPending(true);
        try {
            await onClick();
        } catch (error) {
            // The following state remains controlled by the caller, so a rejected
            // action cannot leave this button in an independently optimistic state.
            console.error('[FollowButton] Follow action failed', error);
        } finally {
            pendingRef.current = false;
            setIsPending(false);
        }
    };

    return (
        <motion.button
            type="button"
            whileHover={isPending ? undefined : { y: -1 }}
            whileTap={isPending ? undefined : { scale: 0.96 }}
            onClick={handleClick}
            disabled={isPending}
            aria-busy={isPending}
            aria-pressed={isFollowing}
            aria-label={isPending ? 'Updating follow status' : (isFollowing ? 'Unfollow this member' : 'Follow this member')}
            className={`pressable flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-extrabold shadow-sm backdrop-blur-xl ${isFollowing
                ? 'border-primary/25 bg-primary/12 text-primary hover:bg-primary/18'
                : 'border-border bg-surface/70 text-foreground hover:border-primary/25 hover:bg-muted'
                } disabled:cursor-not-allowed disabled:opacity-70`}
        >
            {isPending
                ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                : isFollowing
                    ? <UserCheck className="h-4 w-4" aria-hidden="true" />
                    : <UserPlus className="h-4 w-4" aria-hidden="true" />}
            <span>{isPending ? 'Updating...' : (isFollowing ? 'Following' : 'Follow')}</span>
        </motion.button>
    );
}
