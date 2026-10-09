import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Signup from '../pages/Signup';
import { mockDb } from '../mockDb';

const staleProfileCheck = vi.hoisted(() => vi.fn());
vi.mock('../mockDb', () => ({ mockDb: {
    isEmailTaken: staleProfileCheck, isUsernameTaken: vi.fn(), register: vi.fn(),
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
        staleProfileCheck.mockReset().mockResolvedValue(true);
        vi.mocked(mockDb.isUsernameTaken).mockReset().mockResolvedValue(false);
        vi.mocked(mockDb.register).mockReset();
    });

    it('lets an email with a leftover Firestore profile reach signup without reserving the old account', async () => {
        const form = signup();
        await act(async () => fireEvent.submit(form));
        expect(staleProfileCheck).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Username')).toBeVisible();
        expect(mockDb.register).not.toHaveBeenCalled();
    });

    it('still rejects an email Firebase Auth says belongs to an active account', async () => {
        const form = signup();
        await act(async () => fireEvent.submit(form));
        fireEvent.change(screen.getByLabelText('Username'), { target: { name: 'username', value: 'avery' } });
        vi.mocked(mockDb.register).mockRejectedValueOnce({ code: 'auth/email-already-in-use' });
        await act(async () => fireEvent.submit(screen.getByLabelText('Username').closest('form')!));
        expect(screen.getByRole('alert')).toHaveTextContent('This email is already registered');
        expect(screen.getByLabelText('Username')).toHaveValue('avery');
        expect(mockDb.register).toHaveBeenCalledTimes(1);
        expect(mockDb.isUsernameTaken).not.toHaveBeenCalled();
    });

    it('keeps the profile editable when the authoritative signup lookup finds a newly taken username', async () => {
        const form = signup();
        await act(async () => fireEvent.submit(form));
        fireEvent.change(screen.getByLabelText('Username'), { target: { name: 'username', value: 'avery' } });
        vi.mocked(mockDb.register).mockRejectedValueOnce({ code: 'signup/username-taken' });
        await act(async () => fireEvent.submit(screen.getByLabelText('Username').closest('form')!));
        expect(screen.getByRole('alert')).toHaveTextContent('That username was just taken');
        expect(screen.getByLabelText('Username')).toHaveValue('avery');
        expect(mockDb.isUsernameTaken).not.toHaveBeenCalled();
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
