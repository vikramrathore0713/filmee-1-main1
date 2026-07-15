import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const authMocks = vi.hoisted(() => ({
    useAuth: vi.fn(),
}));

vi.mock('../components/AuthProvider', () => ({
    useAuth: authMocks.useAuth,
}));

import { ThemeProvider, useTheme } from '../components/ThemeContext';

function ThemeReadout() {
    const { theme } = useTheme();
    return <output aria-label="Resolved theme">{theme}</output>;
}

function installDevicePreference(prefersLight: boolean) {
    const matchMedia = vi.fn().mockReturnValue({
        matches: prefersLight,
        media: '(prefers-color-scheme: light)',
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
    });
    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: matchMedia,
    });
    return matchMedia;
}

describe('theme preference resolution order', () => {
    beforeEach(() => {
        localStorage.removeItem('theme');
        authMocks.useAuth.mockReset();
        authMocks.useAuth.mockReturnValue({ user: null });
    });

    afterEach(() => {
        document.documentElement.classList.remove('dark', 'light');
        delete document.documentElement.dataset.theme;
        document.querySelectorAll('meta[name="theme-color"], meta[name="apple-mobile-web-app-status-bar-style"]')
            .forEach((tag) => tag.remove());
    });

    it('uses a valid saved preference before consulting the device preference', () => {
        localStorage.setItem('theme', 'dark');
        const matchMedia = installDevicePreference(true);

        render(
            <ThemeProvider>
                <ThemeReadout />
            </ThemeProvider>,
        );

        expect(screen.getByLabelText('Resolved theme')).toHaveTextContent('dark');
        expect(document.documentElement).toHaveClass('dark');
        expect(matchMedia).not.toHaveBeenCalled();
    });

    it('keeps Filmee dark until a person explicitly saves a light preference', () => {
        const matchMedia = installDevicePreference(true);

        render(
            <ThemeProvider>
                <ThemeReadout />
            </ThemeProvider>,
        );

        expect(screen.getByLabelText('Resolved theme')).toHaveTextContent('dark');
        expect(document.documentElement).toHaveClass('dark');
        expect(matchMedia).not.toHaveBeenCalled();
    });
});
