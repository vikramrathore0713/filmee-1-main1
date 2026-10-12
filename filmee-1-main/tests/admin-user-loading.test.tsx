import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import AdminDashboard from '../pages/AdminDashboard';

const db = vi.hoisted(() => ({ getMe: vi.fn(), getAllUsers: vi.fn(), getAllContent: vi.fn(), getPendingReports: vi.fn() }));
vi.mock('../mockDb', () => ({ mockDb: db }));
vi.mock('../components/GlassHeader', () => ({ GlassHeader: () => null }));
vi.mock('../components/VerificationBadge', () => ({ VerificationBadge: () => null }));
vi.mock('../components/NetworkProvider', () => ({ showAppConfirm: vi.fn(), showAppToast: vi.fn() }));
vi.mock('../utils/verificationPolicy', () => ({ getVerificationBadgeType: () => null }));

const account = { id: 'fixture-user', username: 'movedtohogworts', displayName: 'Ansh', email: 'fixture@example.invalid' };
const mount = () => render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
beforeEach(() => {
    for (const method of Object.values(db)) method.mockReset();
    db.getMe.mockResolvedValue({ id: 'fixture-admin', isAdmin: true });
    db.getAllUsers.mockResolvedValue([account]);
    db.getAllContent.mockResolvedValue([]);
    db.getPendingReports.mockResolvedValue([]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

it('shows loaded users when the reports query is denied and explains the reports error', async () => {
    db.getPendingReports.mockRejectedValue({ code: 'permission-denied' });
    mount();
    expect(await screen.findByText(account.email)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reported Content' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load reports');
    expect(screen.getByRole('alert')).toHaveTextContent('permission');
    expect(screen.queryByText('No pending reports.')).not.toBeInTheDocument();
});

it('does not keep users waiting for an unresolved reports request', async () => {
    db.getPendingReports.mockImplementation(() => new Promise(() => {}));
    mount();
    expect(await screen.findByText(account.email)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reported Content' }));
    expect(screen.getByRole('status')).toHaveTextContent('Loading reports');
    expect(screen.queryByText('No pending reports.')).not.toBeInTheDocument();
});

it('retains users if content fails and presents an error instead of an empty content result', async () => {
    db.getAllContent.mockRejectedValue(new Error('offline'));
    mount();
    expect(await screen.findByText(account.email)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'All Content' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load content');
    expect(screen.queryByText('No content found.')).not.toBeInTheDocument();
});

it('retries just the failed users request without repeating reports or content', async () => {
    db.getAllUsers.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([account]);
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry loading users' }));
    expect(await screen.findByText(account.email)).toBeVisible();
    expect(db.getAllUsers).toHaveBeenCalledTimes(2);
    expect(db.getAllContent).toHaveBeenCalledOnce();
    expect(db.getPendingReports).toHaveBeenCalledOnce();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('finds users by handle, name, and email and distinguishes no matches', async () => {
    mount();
    await screen.findByText(account.email);
    const search = screen.getByRole('searchbox', { name: 'Find a user' });
    for (const text of [' @MOVEDTOHOGWORTS ', 'ANSH', 'FIXTURE@EXAMPLE.INVALID']) {
        fireEvent.change(search, { target: { value: text } });
        expect(screen.getByText(account.email)).toBeVisible();
    }
    fireEvent.change(search, { target: { value: 'missing' } });
    expect(screen.queryByText(account.email)).not.toBeInTheDocument();
    expect(screen.getByText('No users match your search.')).toBeVisible();
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByText(account.email)).toBeVisible();
});

it('shows a genuine empty users result and disables bulk sync', async () => {
    db.getAllUsers.mockResolvedValue([]);
    mount();
    expect(await screen.findByText('No users found.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Sync All Users' })).toBeDisabled();
});

it('does not expose or request admin data to a non-admin', async () => {
    db.getMe.mockResolvedValue({ id: 'ordinary-user', isAdmin: false });
    mount();
    await screen.findByRole('heading', { name: 'Page unavailable' });
    expect(db.getAllUsers).not.toHaveBeenCalled();
    expect(db.getAllContent).not.toHaveBeenCalled();
    expect(db.getPendingReports).not.toHaveBeenCalled();
});

it('exits the loading screen if the authentication lookup fails', async () => {
    db.getMe.mockRejectedValue(new Error('offline'));
    mount();
    await screen.findByRole('heading', { name: 'Page unavailable' });
    expect(db.getAllUsers).not.toHaveBeenCalled();
});

it('keeps the loading state distinct from an empty users result', async () => {
    let resolveUsers!: (value: typeof account[]) => void;
    db.getAllUsers.mockImplementation(() => new Promise(resolve => { resolveUsers = resolve; }));
    mount();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Loading users'));
    expect(screen.queryByText('No users found.')).not.toBeInTheDocument();
    await act(async () => resolveUsers([account]));
    expect(screen.getByText(account.email)).toBeVisible();
});
