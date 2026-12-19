import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
    user: null as { id: string } | null,
    loading: false,
    standalone: false,
}));

vi.mock('../components/AuthProvider', () => ({
    useAuth: () => ({ user: state.user, loading: state.loading }),
}));
vi.mock('../utils/pwaInstallEnvironment', () => ({ getInstallIssue: () => null }));
vi.mock('../utils/pwaLaunch', () => ({ isStandaloneDisplayMode: () => state.standalone }));

import { PwaInstallPromotion, PwaProvider, usePwa } from '../components/PwaProvider';

const acknowledgementKey = (id: string) => `filmee:pwa-install-help-acknowledged:${id}`;

function Controls({ paused = false }: { paused?: boolean }) {
    const navigate = useNavigate();
    const { showInstallHelp } = usePwa();
    return <>
        <button onClick={() => navigate('/home')}>Go home</button>
        <button onClick={() => navigate('/profile')}>Go to profile</button>
        <button onClick={showInstallHelp}>Open install help</button>
        <PwaInstallPromotion paused={paused} />
    </>;
}

function app(path = '/home', paused = false) {
    return <PwaProvider>
        <MemoryRouter initialEntries={[path]}><Controls paused={paused} /></MemoryRouter>
    </PwaProvider>;
}

describe('homepage phone install instructions', () => {
    beforeEach(() => {
        state.user = { id: 'member-a' };
        state.loading = false;
        state.standalone = false;
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone)');
    });

    it.each([
        ['iPhone', 'Mozilla/5.0 (iPhone)', 'iPhone and iPad steps', 'Safari'],
        ['Android', 'Mozilla/5.0 (Linux; Android 15)', 'Android steps', 'Chrome, Samsung Internet or Microsoft Edge'],
    ])('shows %s steps on the first home visit and remembers Got it across reloads', async (_phone, agent, label, browser) => {
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent);
        const view = render(app());
        expect(await screen.findByRole('list', { name: label })).toHaveTextContent(`Open Filmee in ${browser}`);
        expect(screen.queryByRole('button', { name: 'Close dialog' })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Got it' }));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument());
        expect(localStorage.getItem(acknowledgementKey('member-a'))).toBe('true');

        view.unmount();
        render(app());
        expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument();
    });

    it('remembers the optional Not now choice and keeps manual instructions available', async () => {
        const view = render(app());
        await userEvent.click(await screen.findByRole('button', { name: 'Not now' }));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument());
        expect(localStorage.getItem(acknowledgementKey('member-a'))).toBe('true');
        view.unmount(); render(app());
        expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Open install help' }));
        expect(await screen.findByRole('list', { name: 'iPhone and iPad steps' })).toBeVisible();
    });

    it('waits for login to finish before showing the instructions', async () => {
        state.user = null;
        const view = render(app());
        expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument();
        state.user = { id: 'member-a' };
        state.loading = true;
        view.rerender(app());
        expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument();
        state.loading = false;
        view.rerender(app());
        expect(await screen.findByRole('list', { name: 'iPhone and iPad steps' })).toBeInTheDocument();
    });

    it('defers automatic installation guidance during an introductory home visit', async () => {
        const view = render(app('/home', true));
        expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument();
        view.rerender(app('/home', false));
        expect(await screen.findByRole('dialog', { name: 'Install Filmee' })).toBeInTheDocument();
        view.rerender(app('/home', true));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument());
    });

    it('allows the tutorial to open installation help manually while automatic promotion is paused', async () => {
        render(app('/home', true));
        await userEvent.click(screen.getByRole('button', { name: 'Open install help' }));
        expect(await screen.findByRole('dialog', { name: 'Install Filmee' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Close dialog' })).toBeInTheDocument();
    });

    it('requires Got it and shows the help again after an unacknowledged home visit', async () => {
        render(app());
        expect(await screen.findByRole('dialog', { name: 'Install Filmee' })).toBeInTheDocument();
        await userEvent.keyboard('{Escape}');
        expect(screen.getByRole('dialog', { name: 'Install Filmee' })).toBeInTheDocument();
        expect(localStorage.getItem(acknowledgementKey('member-a'))).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Go to profile' }));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: 'Go home' }));
        expect(await screen.findByRole('dialog', { name: 'Install Filmee' })).toBeInTheDocument();
    });

    it('keeps acknowledgements separate for different accounts', async () => {
        const view = render(app());
        await userEvent.click(await screen.findByRole('button', { name: 'Got it' }));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument());
        state.user = { id: 'member-b' };
        view.rerender(app());
        expect(await screen.findByRole('dialog', { name: 'Install Filmee' })).toBeInTheDocument();
        expect(localStorage.getItem(acknowledgementKey('member-b'))).toBeNull();
    });

    it('closes unacknowledged help when switching to an account that already acknowledged it', async () => {
        localStorage.setItem(acknowledgementKey('member-b'), 'true');
        const view = render(app());
        expect(await screen.findByRole('dialog', { name: 'Install Filmee' })).toBeInTheDocument();
        state.user = { id: 'member-b' };
        view.rerender(app());
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument());
        expect(localStorage.getItem(acknowledgementKey('member-a'))).toBeNull();
    });

    it.each(['profile', 'desktop', 'installed'])('does not automatically prompt on %s', (caseName) => {
        if (caseName === 'desktop') vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (X11; Linux x86_64)');
        if (caseName === 'installed') state.standalone = true;
        render(app(caseName === 'profile' ? '/profile' : '/home'));
        expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument();
    });

    it('keeps manual help available and only acknowledges it with Got it', async () => {
        render(app('/profile'));
        await userEvent.click(screen.getByRole('button', { name: 'Open install help' }));
        await userEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument());
        expect(localStorage.getItem(acknowledgementKey('member-a'))).toBeNull();
        await userEvent.click(screen.getByRole('button', { name: 'Open install help' }));
        await userEvent.click(screen.getByRole('button', { name: 'Got it' }));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: 'Go home' }));
        expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument();
    });

    it('still dismisses and remembers Got it for the session when storage is blocked', async () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('storage blocked'); });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage blocked'); });
        render(app());
        await userEvent.click(await screen.findByRole('button', { name: 'Got it' }));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: 'Go to profile' }));
        fireEvent.click(screen.getByRole('button', { name: 'Go home' }));
        expect(screen.queryByRole('dialog', { name: 'Install Filmee' })).not.toBeInTheDocument();
    });
});
