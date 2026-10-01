import { motion, useReducedMotion } from 'framer-motion';
import { Heart } from 'lucide-react';

export interface PostLikeBurst {
    id: number;
    x: number;
    y: number;
    destinationX: number;
    destinationY: number;
}

/** A brief acknowledgement at the tap, then a visual handoff to the Like action. */
export function PostLikeHeart({ burst, onComplete }: { burst: PostLikeBurst; onComplete: () => void }) {
    const reduceMotion = useReducedMotion();
    return (
        <motion.span
            key={burst.id}
            data-like-burst
            aria-hidden="true"
            className="home-like-burst"
            style={{ left: burst.x - 36, top: burst.y - 36 }}
            initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.4 }}
            animate={reduceMotion ? { opacity: [0, 1, 1, 0] } : {
                opacity: [0, 1, 1, 0],
                scale: [0.4, 1.12, 1, 0.2],
                x: [0, 0, 0, burst.destinationX - burst.x],
                y: [0, 0, 0, burst.destinationY - burst.y],
                rotate: [-12, 0, 0, 0],
            }}
            transition={{ duration: reduceMotion ? 0.4 : 0.85, times: [0, 0.2, 0.52, 1], ease: 'easeInOut' }}
            onAnimationComplete={onComplete}
        >
            <Heart fill="currentColor" strokeWidth={1.3} />
        </motion.span>
    );
}
