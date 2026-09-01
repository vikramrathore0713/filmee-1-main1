import React from 'react';
import { Edit3 } from 'lucide-react';
import { motion } from 'framer-motion';

interface TweetButtonProps {
    onClick?: () => void;
}

export function TweetButton({ onClick }: TweetButtonProps) {
    return (
        <motion.button
            type="button"
            data-home-tour-anchor="compose"
            aria-label="Create a new post"
            title="Create a new post"
            whileHover={{ scale: 1.025, y: -1 }}
            whileTap={{ scale: 0.94, y: 1 }}
            transition={{ type: 'spring', stiffness: 440, damping: 24 }}
            onClick={onClick}
            className="group fixed bottom-[calc(var(--app-navigation-inset)+0.75rem)] right-[max(1rem,var(--safe-area-right))] z-40 h-15 w-15 rounded-full focus-visible:outline-none lg:bottom-6 lg:right-6"
        >
            <span className="relative flex h-15 w-15 items-center justify-center rounded-full border border-cinema-cyan/35 bg-primary text-primary-foreground transition-colors duration-150 group-hover:border-cinema-cyan/60 group-hover:bg-primary/90">
                <Edit3 className="h-6 w-6" aria-hidden="true" />
            </span>
        </motion.button>
    );
}
