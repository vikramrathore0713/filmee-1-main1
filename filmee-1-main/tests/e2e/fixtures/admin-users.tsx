import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import AdminDashboard from '../../../pages/AdminDashboard';
import { mockDb } from '../../../mockDb';
import type { User } from '../../../types';
import '../../../src/index.css';

document.documentElement.className = 'dark';
const params = new URLSearchParams(location.search);
const accounts = [
    { id: 'fixture-user', username: 'movedtohogworts', displayName: 'Ansh', email: 'fixture@example.invalid', bio: '', profileImageUrl: '' },
    { id: 'fixture-other', username: 'someoneelse', displayName: 'Other user', email: 'other@example.invalid', bio: '', profileImageUrl: '' },
] as User[];
let usersAttempts = 0;
mockDb.getMe = async () => ({ ...accounts[1], isAdmin: true });
mockDb.getAllUsers = async () => {
    if (params.has('usersFail') && usersAttempts++ === 0) throw new Error('offline fixture');
    return accounts;
};
mockDb.getAllContent = async () => [];
mockDb.getPendingReports = async () => { throw Object.assign(new Error('reports denied fixture'), { code: 'permission-denied' }); };
createRoot(document.getElementById('root')!).render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
