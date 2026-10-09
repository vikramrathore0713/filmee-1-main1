import React, { useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';

type ComposerKind = 'review' | 'dialog';

/** Two screens inside the existing modal, rather than two flex children sharing its height. */
export function ComposerScreenStack({ active, choice, composer, onSettled }: {
    active: ComposerKind | null;
    choice: React.ReactNode;
    composer: (kind: ComposerKind) => React.ReactNode;
    onSettled: () => void;
}) {
    const reduceMotion = useReducedMotion();
    const [retained, setRetained] = useState(active);
    const progress = useMotionValue(active ? 1 : 0);
    const choiceX = useTransform(progress, value => `${value * -25}%`);
    const composerX = useTransform(progress, value => `${(1 - value) * 100}%`);
    const choiceRef = useRef<HTMLDivElement>(null);
    const composerRef = useRef<HTMLDivElement>(null);
    const settled = useRef(onSettled);
    settled.current = onSettled;

    useLayoutEffect(() => {
        if (active) setRetained(active);
        let cancelled = false;
        const finish = () => {
            if (cancelled) return;
            if (!active) setRetained(null);
            // Never steal focus from a field the user has already tapped. A
            // navigation control supplies accessible focus without opening iOS's keyboard.
            const screen = active ? composerRef.current : choiceRef.current;
            if (screen && !screen.contains(document.activeElement)) {
                screen.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
            }
            settled.current();
        };
        const controls = animate(progress, active ? 1 : 0, {
            duration: reduceMotion ? 0 : active ? 0.28 : 0.25,
            ease: active ? [0.22, 1, 0.36, 1] : [0.4, 0, 0.2, 1],
            onComplete: finish,
        });
        return () => { cancelled = true; controls.stop(); };
    }, [active, reduceMotion, progress]);

    const visibleComposer = active ?? retained;
    return (
        <div className="composer-screen-stack relative flex min-h-0 flex-1 overflow-hidden" data-composer-active={active ?? 'choice'}>
            <motion.div ref={choiceRef} style={{ x: choiceX }} inert={Boolean(active)} aria-hidden={Boolean(active)}
                data-composer-screen="choice" className="composer-screen-layer absolute inset-0 flex min-h-0 flex-col bg-card">
                {choice}
            </motion.div>
            {visibleComposer && <motion.div ref={composerRef} style={{ x: composerX }} inert={!active} aria-hidden={!active}
                data-composer-screen={visibleComposer} className="composer-screen-layer absolute inset-0 z-10 flex min-h-0 flex-col bg-card">
                {composer(visibleComposer)}
            </motion.div>}
        </div>
    );
}
