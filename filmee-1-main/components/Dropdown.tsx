import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MoreHorizontal, Edit, Trash2, Flag } from 'lucide-react';

interface DropdownProps {
  onEdit?: () => void;
  onDelete?: () => void;
  onReport?: () => void;
}

export function Dropdown({ onEdit, onDelete, onReport }: DropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const node = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const initialFocusRef = useRef<'first' | 'last'>('first');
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
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  };

  const activateItem = (callback: () => void) => {
    closeMenu();
    triggerRef.current?.focus();
    callback();
  };

  const handleClickOutside = (e: MouseEvent) => {
    if (node.current?.contains(e.target as Node)) {
      return;
    }
    closeMenu();
  };

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu(true);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
      const focusFrame = window.requestAnimationFrame(() => {
        const items = getMenuItems();
        const item = initialFocusRef.current === 'last' ? items.at(-1) : items[0];
        item?.focus();
      });

      return () => {
        window.cancelAnimationFrame(focusFrame);
        document.removeEventListener('mousedown', handleClickOutside);
        document.removeEventListener('keydown', handleEscape);
      };
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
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
    items[nextIndex]?.focus();
  };

  return (
    <div ref={node} className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (isOpen) {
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
      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-orientation="vertical"
            initial={{ opacity: 0, scale: 0.94, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ type: 'spring', stiffness: 480, damping: 32 }}
            className="absolute right-0 z-[70] mt-2 w-44 origin-top-right overflow-hidden rounded-xl border border-border/80 bg-popover p-1.5 text-popover-foreground shadow-[0_18px_48px_rgba(0,0,0,0.2)]"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleMenuKeyDown}
            onBlur={(event) => {
              const nextTarget = event.relatedTarget;
              if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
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
        )}
      </AnimatePresence>
    </div>
  );
}
