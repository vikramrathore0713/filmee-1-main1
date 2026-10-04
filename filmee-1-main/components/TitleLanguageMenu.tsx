import React, { useEffect, useRef, useState } from 'react';
import { useRouteVisible } from './RouteVisibility';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Check, ChevronDown } from 'lucide-react';

export function TitleLanguageMenu({ label, options, value, loading, onChange, onOpen, compact = false }: {
    label: string;
    options: Array<{ code: string; label: string }>;
    value: string;
    loading: boolean;
    onChange: (language: string) => void;
    onOpen: () => void;
    compact?: boolean;
}) {
    const selectedLabel = options.find(option => option.code === value)?.label;
    const [menuZIndex, setMenuZIndex] = useState(120);
    const visible = useRouteVisible();
    const closeMenu = useRef(() => {});
    useEffect(() => { if (!visible) closeMenu.current(); }, [visible]);
    const prepareMenu = (button: HTMLElement) => {
        // Portaled menus must stay above their owning dialog's backdrop.
        const dialog = button.closest<HTMLElement>('[data-modal-layer]');
        setMenuZIndex(dialog ? Number(getComputedStyle(dialog).zIndex) + 2 : 120);
        onOpen();
    };
    return <Menu>{({ open, close }) => { closeMenu.current = close; return <>
        <MenuButton
            className="title-language-trigger"
            data-compact={compact}
            data-filtered={Boolean(value)}
            aria-label={`${label} language${selectedLabel ? `: ${selectedLabel}` : ''}`}
            title={selectedLabel ?? `Filter ${label.toLowerCase()} by language`}
            onClick={event => prepareMenu(event.currentTarget)}
            onKeyDown={event => {
                if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) prepareMenu(event.currentTarget);
            }}
        >
            <ChevronDown aria-hidden="true" strokeWidth={1.7} />
        </MenuButton>
        <MenuItems
            aria-hidden={!open || !visible}
            anchor={{ to: 'bottom end', gap: 6, padding: 8 }}
            portal
            modal={false}
            transition
            className="title-language-menu"
            style={{ zIndex: menuZIndex, display: visible ? undefined : 'none' }}
        >
            {[{ code: '', label: 'All languages' }, ...options].map(option => <MenuItem key={option.code}>
                <button
                    type="button"
                    className="title-language-option"
                    aria-label={option.label}
                    aria-current={value === option.code ? 'true' : undefined}
                    data-selected={value === option.code}
                    onClick={() => onChange(option.code)}
                >
                    <span>{option.label}</span>
                    {value === option.code && <Check aria-hidden="true" />}
                </button>
            </MenuItem>)}
            {loading && options.length === 0 && <p className="title-language-hint" role="status">Loading languages…</p>}
        </MenuItems>
    </>; }}</Menu>;
}
