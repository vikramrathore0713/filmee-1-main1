import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { MoreHorizontal } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useRouteVisible } from './RouteVisibility';

interface ProfileActionsMenuProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: React.ReactNode;
}

// Unlike a post menu, this trigger can be at either end of the profile actions
// row. Keep its existing appearance while placing the menu in the visible canvas.
export function ProfileActionsMenu({ open, onOpenChange, children }: ProfileActionsMenuProps) {
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const boundaryRef = useRef<HTMLDivElement>(null);
    const pressWasOpen = useRef<boolean | null>(null);
    const initialFocus = useRef<'first' | 'last'>('first');
    const id = useId();
    const { key: routeKey } = useLocation();
    const visible = useRouteVisible();
    const reducedMotion = useReducedMotion();
    const active = open && visible;
    const [position, setPosition] = useState({ left: 0, top: 0, width: 224, maxHeight: 0 });
    const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
    const close = (restoreFocus = false) => {
        onOpenChange(false);
        if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
    };

    // Retained routes keep the old location context. Visibility is therefore
    // essential: a body portal must disappear as soon as its screen goes inactive.
    useLayoutEffect(() => { onOpenChange(false); }, [routeKey, visible, onOpenChange]);

    useLayoutEffect(() => {
        if (!active) return;
        const updatePosition = () => {
            const trigger = triggerRef.current?.getBoundingClientRect();
            if (!trigger || !menuRef.current || !boundaryRef.current) return;
            const viewport = window.visualViewport;
            const viewportLeft = viewport?.offsetLeft ?? 0;
            const viewportTop = viewport?.offsetTop ?? 0;
            const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth);
            const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
            const safeArea = getComputedStyle(boundaryRef.current);
            const inset = (value: string) => Math.max(8, Number.parseFloat(value) || 0);
            let leftBound = viewportLeft + inset(safeArea.paddingLeft);
            const rightBound = viewportRight - inset(safeArea.paddingRight);
            let topBound = viewportTop + inset(safeArea.paddingTop);
            let bottomBound = viewportBottom - inset(safeArea.paddingBottom);
            document.querySelectorAll<HTMLElement>('header, nav[aria-label="Primary navigation"]').forEach(element => {
                const style = getComputedStyle(element);
                if (style.position !== 'fixed' && style.position !== 'sticky') return;
                const rect = element.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                if (element.tagName === 'HEADER' && rect.top <= viewportTop + 1) topBound = Math.max(topBound, rect.bottom + 8);
                else if (element.tagName === 'NAV') {
                    if (rect.width > (viewportRight - viewportLeft) / 2 && rect.bottom >= viewportBottom - 1) bottomBound = Math.min(bottomBound, rect.top - 8);
                    else if (rect.left <= viewportLeft && rect.height > (viewportBottom - viewportTop) / 2) leftBound = Math.max(leftBound, rect.right + 8);
                }
            });
            const width = Math.min(224, Math.max(0, rightBound - leftBound));
            const maxHeight = Math.max(0, bottomBound - topBound);
            const height = Math.min(menuRef.current.scrollHeight + 2, maxHeight);
            const below = bottomBound - trigger.bottom - 8;
            const above = trigger.top - 8 - topBound;
            const top = below < height && above > below ? trigger.top - height - 8 : trigger.bottom + 8;
            const next = {
                left: Math.max(leftBound, Math.min(trigger.right - width, rightBound - width)),
                top: Math.max(topBound, Math.min(top, bottomBound - height)),
                width,
                maxHeight,
            };
            setPosition(previous => Object.keys(next).every(key => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next);
        };
        let frame: number | null = null;
        const schedule = () => {
            if (frame !== null) return;
            frame = requestAnimationFrame(() => { frame = null; updatePosition(); });
        };
        updatePosition();
        window.addEventListener('scroll', schedule, true);
        window.addEventListener('resize', schedule);
        window.visualViewport?.addEventListener('resize', schedule);
        window.visualViewport?.addEventListener('scroll', schedule);
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
        if (triggerRef.current) observer?.observe(triggerRef.current);
        observer?.observe(menuRef.current!);
        return () => {
            if (frame !== null) cancelAnimationFrame(frame);
            window.removeEventListener('scroll', schedule, true);
            window.removeEventListener('resize', schedule);
            window.visualViewport?.removeEventListener('resize', schedule);
            window.visualViewport?.removeEventListener('scroll', schedule);
            observer?.disconnect();
        };
    }, [active]);

    useEffect(() => {
        if (!active) return;
        const outside = (event: PointerEvent) => {
            const target = event.target as Node;
            if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) onOpenChange(false);
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            close(true);
        };
        document.addEventListener('pointerdown', outside);
        document.addEventListener('keydown', escape);
        const frame = requestAnimationFrame(() => {
            const controls = items();
            (initialFocus.current === 'last' ? controls.at(-1) : controls[0])?.focus({ preventScroll: true });
        });
        return () => {
            cancelAnimationFrame(frame);
            document.removeEventListener('pointerdown', outside);
            document.removeEventListener('keydown', escape);
        };
    }, [active, onOpenChange]);

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        const controls = items();
        const current = controls.indexOf(document.activeElement as HTMLButtonElement);
        let index: number;
        switch (event.key) {
            case 'ArrowDown': index = (current + 1) % controls.length; break;
            case 'ArrowUp': index = current <= 0 ? controls.length - 1 : current - 1; break;
            case 'Home': index = 0; break;
            case 'End': index = controls.length - 1; break;
            case 'Escape': event.preventDefault(); event.stopPropagation(); close(true); return;
            case 'Tab': {
                event.preventDefault();
                const focusable = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')).filter(element => element.tabIndex >= 0 && !element.hasAttribute('disabled') && !element.closest('[inert], [hidden]') && !menuRef.current?.contains(element) && element.getClientRects().length > 0);
                const next = event.shiftKey ? triggerRef.current : focusable[focusable.indexOf(triggerRef.current!) + 1];
                close();
                (next ?? triggerRef.current)?.focus({ preventScroll: true });
                return;
            }
            default: return;
        }
        event.preventDefault();
        controls[index]?.focus({ preventScroll: true });
    };

    return <>
        <motion.button
            ref={triggerRef} type="button" whileTap={reducedMotion ? undefined : { scale: 0.95 }}
            aria-label="More profile actions" aria-haspopup="menu" aria-expanded={active} aria-controls={active ? id : undefined}
            onPointerDown={() => { pressWasOpen.current = active; }}
            onPointerCancel={() => { pressWasOpen.current = null; }}
            onClick={event => {
                const wasOpen = event.detail === 0 ? active : pressWasOpen.current ?? active;
                pressWasOpen.current = null;
                initialFocus.current = 'first';
                onOpenChange(!wasOpen);
            }}
            onKeyDown={event => {
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                event.preventDefault();
                initialFocus.current = event.key === 'ArrowUp' ? 'last' : 'first';
                onOpenChange(true);
            }}
            className="icon-button pressable shrink-0 rounded-xl border-border/70 bg-surface"
        ><MoreHorizontal className="h-5 w-5 text-muted-foreground" aria-hidden="true" /></motion.button>
        {active && createPortal(
            <div ref={boundaryRef} className="pointer-events-none fixed inset-0 z-[120]" style={{ paddingTop: 'var(--safe-area-top, 0px)', paddingRight: 'var(--safe-area-right, 0px)', paddingBottom: 'var(--safe-area-bottom, 0px)', paddingLeft: 'var(--safe-area-left, 0px)' }}>
                <div ref={menuRef} id={id} role="menu" aria-label="Profile actions" aria-orientation="vertical"
                    style={{ position: 'fixed', ...position }}
                    className="cinema-surface pointer-events-auto overflow-y-auto overscroll-contain rounded-[14px] p-1.5 shadow-2xl"
                    onKeyDown={handleKeyDown}
                    onClickCapture={event => {
                        if (!(event.target instanceof Element)) return;
                        const item = event.target.closest<HTMLButtonElement>('[role="menuitem"]');
                        if (item && !item.disabled) triggerRef.current?.focus({ preventScroll: true });
                    }}
                    onBlur={event => {
                        if (!(event.relatedTarget instanceof Node) || (!event.currentTarget.contains(event.relatedTarget) && !triggerRef.current?.contains(event.relatedTarget))) close();
                    }}
                >{children}</div>
            </div>, document.body,
        )}
    </>;
}
