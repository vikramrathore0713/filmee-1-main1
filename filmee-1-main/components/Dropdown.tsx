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
  const menuId = React.useId();

  const handleClickOutside = (e: MouseEvent) => {
    if (node.current?.contains(e.target as Node)) {
      return;
    }
    setIsOpen(false);
  };

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
    } else {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  return (
    <div ref={node} className="relative inline-block text-left">
      <button
        type="button"
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        className={`icon-button pressable h-11 w-11 ${isOpen ? 'border-border bg-muted text-foreground' : ''}`}
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            id={menuId}
            role="menu"
            aria-orientation="vertical"
            initial={{ opacity: 0, scale: 0.94, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ type: 'spring', stiffness: 480, damping: 32 }}
            className="absolute right-0 z-[70] mt-2 w-44 origin-top-right overflow-hidden rounded-lg border border-primary/20 bg-popover p-1 text-popover-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              {onEdit && (
                <button
                  type="button"
                  className="pressable flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-foreground hover:bg-primary/[0.06]"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit();
                    setIsOpen(false);
                  }}
                >
                  <Edit className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  className="pressable flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-red-500 hover:bg-muted"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete();
                    setIsOpen(false);
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
              {onReport && (
                <button
                  type="button"
                  className="pressable flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-amber-500 hover:bg-muted"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    onReport();
                    setIsOpen(false);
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
