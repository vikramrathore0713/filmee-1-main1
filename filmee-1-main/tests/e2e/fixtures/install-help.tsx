import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../../../components/AuthProvider';
import { PwaInstallPromotion, PwaProvider } from '../../../components/PwaProvider';
import '../../../src/index.css';

// The browser test supplies the auth-service fixture through request routing.
// No real Firebase sign-in or production data writes are involved.
function changeAccount(id: string | null) {
    if (id) sessionStorage.setItem('install-help-test-user', id);
    else sessionStorage.removeItem('install-help-test-user');
    window.dispatchEvent(new Event('install-help-test-auth-change'));
}

createRoot(document.getElementById('root')!).render(
    <AuthProvider>
        <PwaProvider>
            <MemoryRouter initialEntries={['/home']}>
                <main className="p-6">
                    <h1>Test home</h1>
                    <button onClick={() => changeAccount('member-a')}>Sign in as A</button>
                    <button onClick={() => changeAccount('member-b')}>Sign in as B</button>
                    <button onClick={() => changeAccount(null)}>Sign out</button>
                </main>
                <PwaInstallPromotion />
            </MemoryRouter>
        </PwaProvider>
    </AuthProvider>,
);
