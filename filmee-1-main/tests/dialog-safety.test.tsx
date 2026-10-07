import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportModal } from '../components/ReportModal';
import { CineMatchModals } from '../components/CineMatchModals';
import { PredictionVault } from '../components/PredictionVault';
import { ImageCropperModal } from '../components/ImageCropperModal';
import { ProfileSettingsModal } from '../components/ProfileSettingsModal';
import type { CineMatchResult } from '../utils/cineMatch';

const { createPredictionMock, isUsernameTakenMock } = vi.hoisted(() => ({
    createPredictionMock: vi.fn(),
    isUsernameTakenMock: vi.fn(),
}));

vi.mock('../mockDb', () => ({
    mockDb: {
        createPrediction: createPredictionMock,
        isUsernameTaken: isUsernameTakenMock,
    },
}));

vi.mock('../components/ThemeContext', () => ({
    useTheme: () => ({ theme: 'dark', setTheme: vi.fn() }),
}));

vi.mock('../components/PwaProvider', () => ({
    usePwa: () => ({
        installIssue: null,
        installState: 'unsupported',
        requestInstall: vi.fn(),
    }),
}));

const lockedMatch: CineMatchResult = {
    cineMatchUnlocked: false,
    showLockIcon: true,
    showPercentageIcon: false,
    userAProgress: 6,
    userBProgress: 9,
    userAProgressBar: 40,
    userBProgressBar: 60,
    message: 'Rate more movies to compare your tastes.',
    lockedCTA: 'Keep rating to unlock.',
};

function CineMatchHarness({ data = lockedMatch }: { data?: CineMatchResult }) {
    const [isOpen, setIsOpen] = useState(true);
    return (
        <>
            <button type="button" onClick={() => setIsOpen(true)}>Open Cine Match</button>
            <CineMatchModals
                isOpen={isOpen}
                onClose={() => setIsOpen(false)}
                data={data}
                userAName="Avery"
                userBName="Jordan"
            />
        </>
    );
}

describe('dialog safety and accessible feedback', () => {
    beforeEach(() => {
        createPredictionMock.mockReset();
        isUsernameTakenMock.mockReset();
    });

    it('uses a keyboard-operable reason group and announces report failures', async () => {
        const user = userEvent.setup();
        const onSubmit = vi.fn().mockRejectedValue(new Error('offline'));

        render(<ReportModal isOpen onClose={vi.fn()} onSubmit={onSubmit} />);

        expect(screen.getByRole('dialog', { name: 'Report content' })).toBeInTheDocument();
        const reason = screen.getByRole('radio', { name: 'Spam or Bot Activity' });
        await user.click(reason);
        await user.click(screen.getByRole('button', { name: 'Submit Report' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('We could not submit your report');
        expect(reason).toBeChecked();
        expect(onSubmit).toHaveBeenCalledWith('Spam or Bot Activity');
    });

    it('inherits Escape dismissal and exposes Cine Match progress', async () => {
        const user = userEvent.setup();
        render(<CineMatchHarness />);

        expect(screen.getByRole('dialog', { name: 'Cine Match locked' })).toBeInTheDocument();
        expect(screen.getByRole('progressbar', { name: 'Your Cine Match progress' })).toHaveAttribute('aria-valuenow', '6');
        expect(screen.getByRole('progressbar', { name: "Jordan's Cine Match progress" })).toHaveAccessibleName("Jordan's Cine Match progress");

        await user.keyboard('{Escape}');
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cine Match locked' })).not.toBeInTheDocument());
    });

    it('does not present static Cine Match recommendations as clickable controls', () => {
        const unlockedMatch: CineMatchResult = {
            cineMatchUnlocked: true,
            showLockIcon: false,
            showPercentageIcon: true,
            score: 78,
            scoreBadge: 'PERFECT MATCH',
            commonMovies: [{
                id: 'arrival',
                item: { id: 'arrival', title: 'Arrival', year: 2016, poster: '/arrival.jpg', rating: 8 },
                poster_path: '/arrival.jpg',
                relevance: 0.9,
            }],
            uniqueRecommendationsA: [{
                id: 'moon',
                title: 'Moon',
                poster: '/moon.jpg',
                matchedGenres: ['Science Fiction'],
                recommendationScore: 0.8,
            }],
        };

        render(<CineMatchHarness data={unlockedMatch} />);

        expect(screen.getByText('Arrival').closest('.cursor-pointer')).toBeNull();
        expect(screen.getByText('Moon').closest('.cursor-pointer')).toBeNull();
        expect(screen.queryByRole('button', { name: /Arrival|Moon/ })).not.toBeInTheDocument();
    });

    it('connects Prediction Vault guidance and announces save errors', async () => {
        const user = userEvent.setup();
        createPredictionMock.mockRejectedValue(new Error('save failed'));

        render(
            <PredictionVault
                isOpen
                onClose={vi.fn()}
                movie={{ id: 'movie-1', title: 'The Long Goodbye' }}
            />,
        );

        const prediction = screen.getByRole('textbox', { name: 'Your prediction' });
        expect(prediction).toHaveAccessibleDescription(/cannot be edited/i);
        await user.type(prediction, 'The neighbor knows the truth.');
        await user.click(screen.getByRole('button', { name: 'Save Prediction' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('We could not save that prediction');
        expect(createPredictionMock).toHaveBeenCalledWith(
            'movie-1',
            'The Long Goodbye',
            'The neighbor knows the truth.',
            undefined,
            'movie',
        );
    });

    it('shows a prediction release date without shifting the calendar day', () => {
        render(
            <PredictionVault
                isOpen
                onClose={vi.fn()}
                movie={{ id: 'movie-2', title: 'Tomorrow Story', release_date: '2026-09-29' }}
            />,
        );

        expect(screen.getByText('Releases: September 29, 2026')).toBeInTheDocument();
    });

    it('gives the cropper zoom slider a specific accessible name', () => {
        render(
            <ImageCropperModal
                isOpen
                onClose={vi.fn()}
                imageSrc="data:image/png;base64,example"
                onCropComplete={vi.fn()}
            />,
        );

        expect(screen.getByRole('dialog', { name: 'Edit profile picture' })).toBeInTheDocument();
        expect(screen.getByRole('slider', { name: 'Profile photo zoom' })).toHaveAttribute('aria-valuetext', '1.0 times zoom');
    });

    it('connects profile fields and uses a factual account-deletion confirmation', async () => {
        const user = userEvent.setup();
        render(
            <ProfileSettingsModal
                isOpen
                onClose={vi.fn()}
                user={{
                    id: 'user-1',
                    username: 'avery',
                    displayName: 'Avery Stone',
                    email: 'avery@example.com',
                    bio: 'Movie fan',
                    isProfileSetup: true,
                }}
                onSave={vi.fn()}
                onDeleteAccount={vi.fn()}
            />,
        );

        expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveValue('Avery Stone');
        expect(screen.getByRole('textbox', { name: 'Username' })).toHaveAttribute('aria-describedby', 'profile-username-status');
        expect(screen.getByRole('textbox', { name: 'Bio' })).toHaveAccessibleDescription('9/160 characters');
        expect(screen.getByRole('textbox', { name: 'Email address' })).toHaveAccessibleDescription(/log in again/i);

        await user.click(screen.getByRole('button', { name: 'Delete Account' }));

        expect(screen.getByRole('dialog', { name: 'Delete account confirmation' })).toBeInTheDocument();
        expect(screen.getByText(/account, profile, posts, reviews, replies and movie lists/i)).toBeInTheDocument();
        expect(screen.queryByText(/all your data/i)).not.toBeInTheDocument();
        expect(screen.getByLabelText('Confirm your password')).toHaveAttribute('type', 'password');
        expect(screen.getByRole('button', { name: 'Delete account' })).toBeDisabled();
    });

    it('ignores a stale username availability response', async () => {
        let resolveFirst!: (taken: boolean) => void;
        let resolveSecond!: (taken: boolean) => void;
        isUsernameTakenMock.mockImplementation((candidate: string) => new Promise<boolean>((resolve) => {
            if (candidate === 'first_name') resolveFirst = resolve;
            if (candidate === 'second_name') resolveSecond = resolve;
        }));

        render(
            <ProfileSettingsModal
                isOpen
                onClose={vi.fn()}
                user={{
                    id: 'user-1',
                    username: 'avery',
                    displayName: 'Avery Stone',
                    email: 'avery@example.com',
                    isProfileSetup: true,
                }}
                onSave={vi.fn()}
                onDeleteAccount={vi.fn()}
            />,
        );

        const username = screen.getByRole('textbox', { name: 'Username' });
        fireEvent.change(username, { target: { value: 'first_name' } });
        await waitFor(() => expect(isUsernameTakenMock).toHaveBeenCalledWith('first_name'));
        fireEvent.change(username, { target: { value: 'second_name' } });
        await waitFor(() => expect(isUsernameTakenMock).toHaveBeenCalledWith('second_name'));

        await act(async () => resolveSecond(false));
        expect(await screen.findByText('Username is available')).toBeInTheDocument();
        await act(async () => resolveFirst(true));
        expect(screen.getByText('Username is available')).toBeInTheDocument();
        expect(screen.queryByText('Username is already taken')).not.toBeInTheDocument();
    });
});
