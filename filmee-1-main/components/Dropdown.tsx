import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { MoreHorizontal, Edit, Trash2, Flag } from 'lucide-react';

interface DropdownProps {
  onEdit?: () => void;
  onDelete?: () => void;
  onReport?: () => void;
}

export function Dropdown({ onEdit, onDelete, onReport }: DropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0, maxHeight: 0, width: 176, above: false });
  const reducedMotion = useReducedMotion();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const initialFocusRef = useRef<'first' | 'last'>('first');
  const triggerPressWasOpenRef = useRef<boolean | null>(null);
  const menuId = React.useId();

  const getMenuItems = () => Array.from(
    menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
  );

  const openMenu = (initialFocus: 'first' | 'last' = 'first') => {
    initialFocusRef.current = initialFocus;
    setIsOpen(true);
  };

  const closeMenu = (restoreFocus = false) => {
    setIsOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
    }
  };

  const activateItem = (callback: () => void) => {
    closeMenu();
    triggerRef.current?.focus({ preventScroll: true });
    callback();
  };

  // A portal keeps short cards and feed overflow from clipping menu actions.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      if (!trigger) return;
      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth);
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
      let leftBound = viewportLeft + 8;
      let topBound = viewportTop + 8;
      let bottomBound = viewportBottom - 8;
      // Keep the complete menu clear of sticky headers and the phone's tab bar.
      document.querySelectorAll<HTMLElement>('header, nav[aria-label="Primary navigation"]').forEach((element) => {
        const style = window.getComputedStyle(element);
        if (style.position !== 'fixed' && style.position !== 'sticky') return;
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        if (element.tagName === 'HEADER' && rect.top <= viewportTop + 1) {
          topBound = Math.max(topBound, rect.bottom + 8);
        } else if (element.tagName === 'NAV') {
          if (rect.width > (viewportRight - viewportLeft) / 2 && rect.bottom >= viewportBottom - 1) {
            bottomBound = Math.min(bottomBound, rect.top - 8);
          } else if (rect.left <= viewportLeft && rect.height > (viewportBottom - viewportTop) / 2) {
            leftBound = Math.max(leftBound, rect.right + 8);
          }
        }
      });
      const width = Math.min(176, Math.max(0, viewportRight - 8 - leftBound));
      const availableHeight = Math.max(0, bottomBound - topBound);
      const height = Math.min((menuRef.current ? menuRef.current.scrollHeight + 2 : 146), availableHeight);
      const below = bottomBound - trigger.bottom - 8;
      const above = trigger.top - 8 - topBound;
      const placeAbove = below < height && above > below;
      const preferredTop = placeAbove ? trigger.top - 8 - height : trigger.bottom + 8;
      const next = {
        left: Math.max(leftBound, Math.min(trigger.right - width, viewportRight - 8 - width)),
        top: Math.max(topBound, Math.min(preferredTop, bottomBound - height)),
        width,
        maxHeight: availableHeight,
        above: placeAbove,
      };
      setPosition((previous) => previous.left === next.left && previous.top === next.top && previous.width === next.width && previous.maxHeight === next.maxHeight && previous.above === next.above ? previous : next);
    };
    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('scroll', updatePosition);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updatePosition) : null;
    if (triggerRef.current) observer?.observe(triggerRef.current);
    if (menuRef.current) observer?.observe(menuRef.current);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('scroll', updatePosition);
      observer?.disconnect();
    };
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) closeMenu();
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
      }
    };

    if (isOpen) {
      document.addEventListener('pointerdown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
      const focusFrame = window.requestAnimationFrame(() => {
        const items = getMenuItems();
        const item = initialFocusRef.current === 'last' ? items.at(-1) : items[0];
        item?.focus({ preventScroll: true });
      });

      return () => {
        window.cancelAnimationFrame(focusFrame);
        document.removeEventListener('pointerdown', handleClickOutside);
        document.removeEventListener('keydown', handleEscape);
      };
    }

    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = getMenuItems();
    if (items.length === 0) return;

    const activeIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number | null = null;

    switch (event.key) {
      case 'ArrowDown':
        nextIndex = activeIndex < 0 ? 0 : (activeIndex + 1) % items.length;
        break;
      case 'ArrowUp':
        nextIndex = activeIndex <= 0 ? items.length - 1 : activeIndex - 1;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = items.length - 1;
        break;
      case 'Tab': {
        event.preventDefault();
        event.stopPropagation();
        const controls = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'))
          .filter((element) => element.tabIndex >= 0 && !element.hasAttribute('disabled') && !element.closest('[inert]') && !menuRef.current?.contains(element) && window.getComputedStyle(element).display !== 'none' && window.getComputedStyle(element).visibility !== 'hidden');
        const triggerIndex = controls.indexOf(triggerRef.current!);
        const next = event.shiftKey ? triggerRef.current : controls[triggerIndex + 1];
        closeMenu();
        (next ?? triggerRef.current)?.focus({ preventScroll: true });
        return;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        return;
      default:
        return;
    }

    event.preventDefault();
    event.stopPropagation();
    items[nextIndex]?.focus({ preventScroll: true });
  };

  return (
    <div className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onPointerDown={() => {
          // A touch browser can blur the menu without focusing this button
          // before click. Preserve the tap's intent across that dismissal.
          triggerPressWasOpenRef.current = isOpen;
        }}
        onPointerCancel={() => { triggerPressWasOpenRef.current = null; }}
        onClick={(e) => {
          e.stopPropagation();
          const wasOpen = e.detail === 0 ? isOpen : (triggerPressWasOpenRef.current ?? isOpen);
          triggerPressWasOpenRef.current = null;
          if (wasOpen) {
            closeMenu();
          } else {
            openMenu('first');
          }
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          event.stopPropagation();
          openMenu(event.key === 'ArrowUp' ? 'last' : 'first');
        }}
        className={`icon-button pressable h-11 w-11 ${isOpen ? 'border-border bg-muted text-foreground' : ''}`}
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>
      {isOpen && createPortal(
        <motion.div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-orientation="vertical"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 480, damping: 32 }}
            style={{ position: 'fixed', left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight, transformOrigin: position.above ? 'bottom right' : 'top right' }}
            className="z-[120] overflow-y-auto overscroll-contain rounded-xl border border-border/80 bg-popover p-1.5 text-popover-foreground shadow-[0_18px_48px_rgba(0,0,0,0.2)]"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleMenuKeyDown}
            onBlur={(event) => {
              const nextTarget = event.relatedTarget;
              if (!(nextTarget instanceof Node) || (!event.currentTarget.contains(nextTarget) && !triggerRef.current?.contains(nextTarget))) {
                closeMenu();
              }
            }}
          >
            <div>
              {onEdit && (
                <button
                  type="button"
                  className="pressable flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-foreground hover:bg-muted/70"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    activateItem(onEdit);
                  }}
                >
                  <Edit className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  className="pressable flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-red-500 hover:bg-red-500/[0.08]"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    activateItem(onDelete);
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
              {onReport && (
                <button
                  type="button"
                  className="pressable flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-amber-500 hover:bg-amber-500/[0.08]"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    activateItem(onReport);
                  }}
                >
                  <Flag className="h-4 w-4" aria-hidden="true" />
                  <span>Report</span>
                </button>
              )}
            </div>
          </motion.div>
      , document.body)}
    </div>
  );
}
