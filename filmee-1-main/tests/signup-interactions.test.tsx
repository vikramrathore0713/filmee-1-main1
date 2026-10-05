import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Signup from '../pages/Signup';
import { mockDb } from '../mockDb';

vi.mock('../mockDb', () => ({ mockDb: {
    isEmailTaken: vi.fn(), isUsernameTaken: vi.fn(), register: vi.fn(),
} }));
vi.mock('../components/ImageCropperModal', () => ({ ImageCropperModal: () => null }));

function signup() {
    render(<MemoryRouter><Signup /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { name: 'displayName', value: 'Avery' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { name: 'email', value: 'avery@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { name: 'password', value: 'test-password' } });
    return screen.getByRole('button', { name: 'Continue to profile' }).closest('form')!;
}

describe('signup request protection', () => {
    beforeEach(() => {
        vi.mocked(mockDb.isEmailTaken).mockReset().mockResolvedValue(false);
        vi.mocked(mockDb.isUsernameTaken).mockReset().mockResolvedValue(false);
        vi.mocked(mockDb.register).mockReset();
    });

    it('starts only one email check for repeated submits and preserves fields on a failed check', async () => {
        let fail!: (error: Error) => void;
        vi.mocked(mockDb.isEmailTaken).mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
        const form = signup();
        act(() => { fireEvent.submit(form); fireEvent.submit(form); });
        expect(mockDb.isEmailTaken).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', { name: 'Checking details' })).toBeDisabled();
        await act(async () => fail(new Error('Connection lost')));
        expect(screen.getByLabelText('Email address')).toHaveValue('avery@example.test');
        await act(async () => fireEvent.submit(form));
        expect(mockDb.isEmailTaken).toHaveBeenCalledTimes(2);
        expect(screen.getByLabelText('Username')).toBeVisible();
    });

    it('registers once for same-turn repeated submits and keeps the profile editable after rejection', async () => {
        const form = signup();
        await act(async () => fireEvent.submit(form));
        fireEvent.change(screen.getByLabelText('Username'), { target: { name: 'username', value: 'avery' } });
        let fail!: (error: Error) => void;
        vi.mocked(mockDb.register).mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
        const profileForm = screen.getByLabelText('Username').closest('form')!;
        await act(async () => { fireEvent.submit(profileForm); fireEvent.submit(profileForm); });
        expect(mockDb.register).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', { name: 'Creating your profile' })).toBeDisabled();
        await act(async () => fail(new Error('Connection lost')));
        expect(screen.getByLabelText('Username')).toHaveValue('avery');
        await act(async () => fireEvent.submit(profileForm));
        expect(mockDb.register).toHaveBeenCalledTimes(2);
    });
});
