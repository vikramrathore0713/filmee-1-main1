import React from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Check, ChevronDown } from 'lucide-react';

export function PopularLanguageMenu({ label, options, value, loading, onChange, onOpen }: {
    label: string;
    options: Array<{ code: string; label: string }>;
    value: string;
    loading: boolean;
    onChange: (language: string) => void;
    onOpen: () => void;
}) {
    const selectedLabel = options.find(option => option.code === value)?.label;
    return <Menu>
        <MenuButton
            className="popular-language-trigger"
            data-filtered={Boolean(value)}
            aria-label={`${label} language${selectedLabel ? `: ${selectedLabel}` : ''}`}
            title={selectedLabel ?? `Filter ${label.toLowerCase()} by language`}
            onClick={onOpen}
            onKeyDown={event => {
                if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) onOpen();
            }}
        >
            <ChevronDown aria-hidden="true" strokeWidth={1.7} />
        </MenuButton>
        <MenuItems
            anchor={{ to: 'bottom end', gap: 6, padding: 8 }}
            portal
            modal={false}
            transition
            className="popular-language-menu"
        >
            {[{ code: '', label: 'All languages' }, ...options].map(option => <MenuItem key={option.code}>
                <button
                    type="button"
                    className="popular-language-option"
                    aria-label={option.label}
                    aria-current={value === option.code ? 'true' : undefined}
                    data-selected={value === option.code}
                    onClick={() => onChange(option.code)}
                >
                    <span>{option.label}</span>
                    {value === option.code && <Check aria-hidden="true" />}
                </button>
            </MenuItem>)}
            {loading && options.length === 0 && <p className="popular-language-hint" role="status">Loading languages…</p>}
        </MenuItems>
    </Menu>;
}
