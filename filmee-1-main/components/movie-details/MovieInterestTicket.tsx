import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Ticket } from 'lucide-react';

export interface MovieInterestBurst {
    id: number;
    x: number;
    y: number;
    destinationX: number;
    destinationY: number;
}

function visibleCenter(element: Element) {
    if (!element.isConnected || element.closest('[hidden], [aria-hidden="true"], [inert]')) return null;
    for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) {
        const style = window.getComputedStyle(ancestor);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0') return null;
    }
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    if (rect.width <= 0 || rect.height <= 0 || x < left || y < top
        || x > left + (viewport?.width ?? window.innerWidth)
        || y > top + (viewport?.height ?? window.innerHeight)) return null;
    return { x, y };
}

/** Measure at acknowledgement time so a delayed save never flies to a hidden navigation. */
export function createMovieInterestBurst(origin: Element, id: number): MovieInterestBurst | null {
    const start = visibleCenter(origin);
    if (!start) return null;
    for (const target of document.querySelectorAll('[data-profile-interest-target]')) {
        const destination = visibleCenter(target);
        if (destination) return { id, ...start, destinationX: destination.x, destinationY: destination.y };
    }
    return null;
}

/** A decorative acknowledgement, above the shell and outside retained route clipping. */
export function MovieInterestTicket({ burst, onComplete }: { burst: MovieInterestBurst; onComplete: () => void }) {
    const reduceMotion = useReducedMotion();
    useEffect(() => {
        // Scroll/resize changes the measured endpoints; dismiss rather than land in the wrong place.
        window.addEventListener('scroll', onComplete, true);
        window.addEventListener('resize', onComplete);
        window.visualViewport?.addEventListener('resize', onComplete);
        window.visualViewport?.addEventListener('scroll', onComplete);
        const timer = window.setTimeout(onComplete, 1250);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('scroll', onComplete, true);
            window.removeEventListener('resize', onComplete);
            window.visualViewport?.removeEventListener('resize', onComplete);
            window.visualViewport?.removeEventListener('scroll', onComplete);
        };
    }, [onComplete]);

    return createPortal(
        <motion.span
            data-interest-burst
            aria-hidden="true"
            className="movie-interest-ticket"
            style={{ left: burst.x - 26, top: burst.y - 26 }}
            initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.4 }}
            animate={reduceMotion ? { opacity: [0, 1, 1, 0] } : {
                opacity: [0, 1, 1, 0],
                scale: [0.4, 1.12, 1, 0.12],
                x: [0, 0, 0, burst.destinationX - burst.x],
                y: [0, -10, -10, burst.destinationY - burst.y],
                rotate: [-15, 8, 0, 0],
            }}
            transition={{ duration: reduceMotion ? 0.35 : 0.85, times: [0, 0.2, 0.45, 1], ease: 'easeInOut' }}
            onAnimationComplete={onComplete}
        >
            <Ticket strokeWidth={1.6} />
        </motion.span>,
        document.body,
    );
}
