import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ preload: vi.fn() }));
vi.mock('../services/googleIdentityService', () => ({ loadGoogleIdentity: mocks.preload }));
import { AccountDeletionDialog } from '../components/AccountDeletionDialog';
beforeEach(() => { vi.clearAllMocks(); mocks.preload.mockResolvedValue(undefined); });
describe('account deletion confirmation', () => {
  it('offers Google confirmation without collecting a password and prevents repeated requests', async () => {
    let finish!: () => void;
    const remove = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    render(<AccountDeletionDialog method="google" onClose={vi.fn()} onDelete={remove} />);
    expect(mocks.preload).toHaveBeenCalledOnce();
    expect(document.querySelector('input[type=password]')).toBeNull();
    const confirm = screen.getByRole('button', { name: 'Confirm with Google' });
    fireEvent.click(confirm); fireEvent.submit(confirm.closest('form')!);
    expect(remove).toHaveBeenCalledExactlyOnceWith('', expect.any(Function));
    expect(screen.getByRole('button', { name: 'Deleting account…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await act(async () => finish());
  });
  it('explains a wrong Google selection and allows retry', async () => {
    const remove = vi.fn().mockRejectedValueOnce({ code: 'auth/user-mismatch' }).mockResolvedValue(undefined);
    render(<AccountDeletionDialog method="google" onClose={vi.fn()} onDelete={remove} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm with Google' })));
    expect(screen.getByRole('alert')).toHaveTextContent('same Google account');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm with Google' })));
    expect(remove).toHaveBeenCalledTimes(2);
  });
  it('keeps password confirmation for existing password accounts', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    render(<AccountDeletionDialog onClose={vi.fn()} onDelete={remove} />);
    expect(mocks.preload).not.toHaveBeenCalled();
    const button = screen.getByRole('button', { name: 'Delete account', exact: true });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Confirm your password'), { target: { value: 'secret' } });
    await act(async () => fireEvent.click(button));
    expect(remove).toHaveBeenCalledExactlyOnceWith('secret', expect.any(Function));
    expect(screen.getByLabelText('Confirm your password')).toHaveValue('');
  });
});
