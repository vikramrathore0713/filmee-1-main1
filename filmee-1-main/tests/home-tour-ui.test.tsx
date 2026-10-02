import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const pwa = vi.hoisted(() => ({
    requestInstall: vi.fn(async () => undefined),
    showInstallHelp: vi.fn(),
    installed: false,
}));
vi.mock('../components/PwaProvider', () => ({
    usePwa: () => ({
        installState: pwa.installed ? 'installed' : 'ios-instructions',
        isStandalone: pwa.installed,
        requestInstall: pwa.requestInstall,
        showInstallHelp: pwa.showInstallHelp,
    }),
}));

import { HomeTour } from '../components/HomeTour';

function app(onFinish = vi.fn()) {
    return <>
        <button data-home-tour-anchor="search">Search</button>
        <button data-home-tour-anchor="experience">Experience</button>
        <button data-home-tour-anchor="compose" hidden>Obsolete hidden Create</button>
        <nav>
            <button data-home-tour-anchor="home">Home</button>
            <button data-home-tour-anchor="popular">Popular</button>
            <button data-home-tour-anchor="compose">Create</button>
        </nav>
        <HomeTour onFinish={onFinish} />
    </>;
}

describe('first-user home tutorial', () => {
    beforeEach(() => {
        pwa.installed = false;
        pwa.requestInstall.mockClear();
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            if (this.hidden) return DOMRect.fromRect({ width: 0, height: 0 });
            if (this.hasAttribute('data-home-tour-card')) return DOMRect.fromRect({ height: 270, width: 384 });
            const anchor = this.getAttribute('data-home-tour-anchor');
            return DOMRect.fromRect(anchor === 'compose'
                ? { y: 640, x: 460, width: 100, height: 64 }
                : { y: 36, x: 460, width: 100, height: 44 });
        });
    });

    it('connects the Create explanation to the visible navigation button', () => {
        render(app());
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        expect(screen.getByRole('heading', { name: 'Start with a Dialog or Review' })).toBeVisible();
        const spotlight = document.querySelector('[data-home-tour-spotlight="compose"]') as HTMLElement;
        const card = document.querySelector('[data-home-tour-card]') as HTMLElement;
        expect(spotlight.style.top).toBe('634px');
        expect(Number.parseFloat(card.style.top) + 270).toBe(622);
        expect(document.querySelector('[data-home-tour-pointer]')).toBeInTheDocument();
    });

    it('explains Experience and ends with a working app-install action', () => {
        const onFinish = vi.fn();
        render(app(onFinish));
        for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        expect(screen.getByRole('heading', { name: 'Find the best way to watch' })).toBeVisible();
        expect(screen.getByText(/best screen and sound format.*before booking/)).toBeVisible();
        expect(document.querySelector('[data-home-tour-spotlight="experience"]')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        expect(screen.getByRole('heading', { name: 'Add Filmee to your home screen' })).toBeVisible();
        expect(screen.getByText(/Safari’s Share menu/)).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Add Filmee' }));
        expect(pwa.requestInstall).toHaveBeenCalledOnce();
        expect(onFinish).toHaveBeenCalledOnce();
    });

    it('lets members who already installed Filmee finish without another install request', () => {
        pwa.installed = true;
        const onFinish = vi.fn();
        render(app(onFinish));
        for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        fireEvent.click(screen.getByRole('button', { name: 'Start exploring' }));
        expect(onFinish).toHaveBeenCalledOnce();
        expect(pwa.requestInstall).not.toHaveBeenCalled();
    });
});
