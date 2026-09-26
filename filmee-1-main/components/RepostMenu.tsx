import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Repeat2 } from 'lucide-react';

interface RepostTriggerProps {
    ref: React.Ref<HTMLButtonElement>;
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
    'aria-haspopup': 'menu';
    'aria-expanded': boolean;
    'aria-controls'?: string;
}

interface RepostMenuProps {
    isReposted: boolean;
    disabled?: boolean;
    onSelect: () => void;
    children: (triggerProps: RepostTriggerProps) => React.ReactNode;
}

/** X-style repost chooser. Quote is intentionally omitted until the app supports it. */
export function RepostMenu({ isReposted, disabled, onSelect, children }: RepostMenuProps) {
    const [isOpen, setIsOpen] = React.useState(false);
    const rootRef = React.useRef<HTMLDivElement>(null);
    const triggerRef = React.useRef<HTMLButtonElement>(null);
    const itemRef = React.useRef<HTMLButtonElement>(null);
    const menuId = React.useId();
    const reduceMotion = useReducedMotion();

    React.useEffect(() => {
        if (!isOpen) return;
        itemRef.current?.focus();

        const closeOnOutsidePress = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            setIsOpen(false);
            triggerRef.current?.focus();
        };

        document.addEventListener('pointerdown', closeOnOutsidePress);
        document.addEventListener('keydown', closeOnEscape);
        return () => {
            document.removeEventListener('pointerdown', closeOnOutsidePress);
            document.removeEventListener('keydown', closeOnEscape);
        };
    }, [isOpen]);

    React.useEffect(() => {
        if (disabled) setIsOpen(false);
    }, [disabled]);

    const openMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (!disabled) setIsOpen(current => !current);
    };

    return (
        <div ref={rootRef} className="relative">
            {children({
                ref: triggerRef,
                onClick: openMenu,
                onKeyDown: (event) => {
                    if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        event.stopPropagation();
                        if (!disabled) setIsOpen(true);
                    }
                },
                'aria-haspopup': 'menu',
                'aria-expanded': isOpen,
                'aria-controls': isOpen ? menuId : undefined,
            })}

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        id={menuId}
                        role="menu"
                        aria-label="Repost options"
                        initial={reduceMotion ? false : { opacity: 0, y: 7, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={reduceMotion ? undefined : { opacity: 0, y: 5, scale: 0.97 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.55 }}
                        className="absolute bottom-full left-1/2 z-[75] mb-2 w-max min-w-44 -translate-x-1/2 overflow-hidden rounded-xl border border-border/80 bg-popover p-1 text-popover-foreground shadow-lg shadow-black/10"
                        onClick={event => event.stopPropagation()}
                    >
                        <button
                            ref={itemRef}
                            type="button"
                            role="menuitem"
                            className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/55 ${isReposted ? 'text-foreground hover:bg-muted' : 'text-emerald-700 hover:bg-emerald-700/[0.07] dark:text-emerald-400 dark:hover:bg-emerald-400/[0.07]'}`}
                            onClick={(event) => {
                                event.stopPropagation();
                                setIsOpen(false);
                                onSelect();
                            }}
                        >
                            <Repeat2 className="h-[17px] w-[17px]" strokeWidth={1.9} aria-hidden="true" />
                            <span>{isReposted ? 'Undo repost' : 'Repost'}</span>
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
