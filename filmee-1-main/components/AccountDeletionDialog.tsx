import React, { useEffect, useRef, useState } from 'react';
import { Modal, ModalContent, Button } from './ui';
import { getUserFacingError } from '../utils/userFacingError';
import { loadGoogleIdentity } from '../services/googleIdentityService';

export function AccountDeletionDialog({ onClose, onDelete, method = 'password' }: { onClose: () => void; onDelete: (password: string, onProgress: (message: string) => void) => Promise<void>; method?: 'password' | 'google' }) {
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState('');
    const [error, setError] = useState('');
    const pending = useRef(false);
    useEffect(() => { if (method === 'google') void loadGoogleIdentity().catch(() => {}); }, [method]);
    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (pending.current || (method === 'password' && !password)) return;
        pending.current = true; setBusy(true); setError(''); setProgress(method === 'google' ? 'Confirming your Google account…' : 'Confirming your password…');
        const credential = password; setPassword('');
        try { await onDelete(credential, setProgress); }
        catch (err) { setError(getUserFacingError(err, 'We could not delete your account. Please try again or contact teamfilmee@gmail.com.')); }
        finally { pending.current = false; setBusy(false); }
    };
    return <Modal isOpen onClose={onClose} closeDisabled={busy} ariaLabel="Delete account confirmation" className="w-full max-w-md">
        <ModalContent className="rounded-2xl border border-slate-500/30 bg-background p-6 text-foreground">
            <form onSubmit={submit} className="space-y-4">
                <h2 className="text-lg font-bold">Delete account?</h2>
                <p className="text-sm text-muted-foreground">Your account, profile, posts, reviews, replies and movie lists will be permanently removed. This cannot be undone.</p>
                {method === 'google' ? <p className="text-sm text-muted-foreground">Confirm with the Google account you use for Filmee. After confirmation, your Filmee account and data will be deleted.</p> : <label className="block text-sm font-medium">Confirm your password
                    <input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} disabled={busy} required className="mt-2 min-h-11 w-full rounded-xl border border-slate-500/40 bg-transparent px-3" />
                </label>}
                {busy && <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{progress}</p>}
                {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
                <div className="flex flex-wrap justify-end gap-3">
                    <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="destructive" disabled={busy || (method === 'password' && !password)} aria-busy={busy}>{busy ? 'Deleting account…' : method === 'google' ? 'Confirm with Google' : 'Delete account'}</Button>
                </div>
            </form>
        </ModalContent>
    </Modal>;
}
