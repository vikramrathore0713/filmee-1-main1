import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const authMocks = vi.hoisted(() => ({
    useAuth: vi.fn(),
}));

vi.mock('../components/AuthProvider', () => ({
    useAuth: authMocks.useAuth,
}));
vi.mock('../mockDb', () => ({ mockDb: { updateUserTheme: vi.fn().mockResolvedValue(undefined) } }));

import { ThemeProvider, useTheme } from '../components/ThemeContext';

function ThemeReadout() {
    const { theme, setTheme } = useTheme();
    return <><output aria-label="Resolved theme">{theme}</output><button onClick={() => void setTheme('light')}>Choose light</button><button onClick={() => void setTheme('dark')}>Choose dark</button></>;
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
        expect(document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute('content', 'black');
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

    it('applies saved light mode to the document and white browser chrome', () => {
        localStorage.setItem('theme', 'light');
        render(<ThemeProvider><ThemeReadout /></ThemeProvider>);
        expect(document.documentElement).toHaveClass('light');
        expect(document.documentElement.style.colorScheme).toBe('light');
        expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', '#ffffff');
        expect(document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute('content', 'default');
    });

    it('keeps the explicit choice when unrelated stale profile data refreshes', () => {
        authMocks.useAuth.mockReturnValue({ user: { id: 'member', theme: 'dark', displayName: 'Member' } });
        const view = render(<ThemeProvider><ThemeReadout /></ThemeProvider>);
        fireEvent.click(screen.getByRole('button', { name: 'Choose light' }));
        authMocks.useAuth.mockReturnValue({ user: { id: 'member', theme: 'dark', displayName: 'Updated member' } });
        view.rerender(<ThemeProvider><ThemeReadout /></ThemeProvider>);
        expect(screen.getByLabelText('Resolved theme')).toHaveTextContent('light');
        expect(document.documentElement).toHaveClass('light');
        expect(localStorage.getItem('theme')).toBe('light');
    });

    it('keeps the native status bar opaque through light and dark theme changes', () => {
        render(<ThemeProvider><ThemeReadout /></ThemeProvider>);
        fireEvent.click(screen.getByRole('button', { name: 'Choose light' }));
        expect(document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute('content', 'default');
        fireEvent.click(screen.getByRole('button', { name: 'Choose dark' }));
        expect(document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute('content', 'black');
        expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', '#09090b');
    });

    it('resolves a different account preference and persists it for the next launch', () => {
        authMocks.useAuth.mockReturnValue({ user: { id: 'first', theme: 'light' } });
        const view = render(<ThemeProvider><ThemeReadout /></ThemeProvider>);
        authMocks.useAuth.mockReturnValue({ user: { id: 'second', theme: 'dark' } });
        view.rerender(<ThemeProvider><ThemeReadout /></ThemeProvider>);
        expect(document.documentElement).toHaveClass('dark');
        expect(localStorage.getItem('theme')).toBe('dark');
        expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', '#09090b');
    });
});
