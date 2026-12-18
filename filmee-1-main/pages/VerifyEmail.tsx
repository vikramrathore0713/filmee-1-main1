import {personalDestination} from '../utils/personalIntent';
import {predictAuthDestination,cancelPredictIntent} from '../utils/predictDraft';
import {interestAuthDestination,cancelInterestIntent} from '../utils/interestIntent';
import React, { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Mail, Loader2 } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { Logo } from '../components/Logo';
import { AccountDeletionDialog } from '../components/AccountDeletionDialog';
import { Button } from '../components/ui';
import { useAuth, AuthLoadingScreen } from '../components/AuthProvider';
import { mockDb } from '../mockDb';
import { needsAccountAction } from '../utils/emailVerification';
import { getUserFacingError } from '../utils/userFacingError';
import { checkEmailVerification, sendVerificationEmail, verificationEmailIsSending, verificationEmailWasSent, verificationResendSeconds } from '../services/emailVerificationService';

export default function VerifyEmail() {
    const { user, loading } = useAuth();
    const [busy, setBusy] = useState<'check' | 'send' | 'logout' | null>(null);
    const pending = useRef(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [seconds, setSeconds] = useState(0);
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const [deleting, setDeleting] = useState(false);
    useEffect(() => {
        if (!user) return;
        const tick = () => { setSeconds(verificationResendSeconds(user.id)); setSent(verificationEmailWasSent(user.id)); setSending(verificationEmailIsSending(user.id)); };
        tick();
        const timer = window.setInterval(tick, 1000);
        return () => window.clearInterval(timer);
    }, [user?.id]);

    const act = async (action: 'check' | 'send' | 'logout') => {
        if (pending.current) return;
        pending.current = true; setBusy(action); setError(''); setMessage('');
        try {
            if (action === 'logout') {cancelPredictIntent();cancelInterestIntent();await mockDb.logout();}
            else if (action === 'check') {
                if (!(await checkEmailVerification())) setMessage('Your email is not verified yet. Open the link in your email, then try again.');
            } else {
                await sendVerificationEmail();
                setSent(true); setSeconds(verificationResendSeconds(user!.id));
                setMessage('Verification email sent. Check your inbox and spam folder.');
            }
        } catch (err) { setError(getUserFacingError(err, 'We could not complete that request. Please try again.')); }
        finally { pending.current = false; setBusy(null); }
    };
    if (loading) return <AuthLoadingScreen />;
    if (!user) return <Navigate to="/login" replace />;
    if (user && !needsAccountAction(user)) return <Navigate to={personalDestination() || predictAuthDestination() || interestAuthDestination() || "/home"} replace />;

    return <AuthShell className="flex min-h-svh items-center justify-center px-5 py-10">
        <main className="w-full max-w-md" aria-labelledby="verify-email-heading">
            <Logo size="h-9" className="text-base text-white" />
            <section className="mt-6 rounded-2xl border border-white/10 bg-[#121016] p-6 sm:p-8">
                <Mail className="mb-5 h-7 w-7 text-[#b8a4ff]" aria-hidden="true" />
                <h1 id="verify-email-heading" className="text-3xl font-semibold tracking-tight">{user?.accountDeletionPending ? 'Finish deleting your account.' : 'Verify your email.'}</h1>
                {user?.accountDeletionPending ? <p className="mt-3 text-sm leading-6 text-slate-400">Your deletion started but did not finish. {user.signupProvider === 'google' ? 'Confirm with Google' : 'Confirm your password'} again to complete it. Data already removed cannot be restored.</p> : <>
                <p className="mt-3 text-sm leading-6 text-slate-400">{sending ? 'Your account is created. Sending a verification link to' : sent ? 'We sent a verification link to' : 'Verify your email address to continue with Filmee.'}</p>
                <p className="mt-1 break-all text-sm font-semibold text-slate-200">{user?.email}</p>
                <p className="mt-4 text-sm leading-6 text-slate-400">Open the link in your email, then return here. Check your spam folder if you don’t see it.</p>
                {message && <p role="status" className="mt-4 text-sm text-slate-300">{message}</p>}
                {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
                <Button type="button" disabled={Boolean(busy) || loading} onClick={() => void act('check')} className="mt-6 min-h-11 w-full rounded-xl !bg-[#8d72c2] !text-white">
                    {busy === 'check' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />} I’ve verified my email
                </Button>
                <button type="button" disabled={Boolean(busy) || sending || seconds > 0 || loading} onClick={() => void act('send')} className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl text-sm text-[#b8a4ff] underline underline-offset-4 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400">
                    {busy === 'send' || sending ? 'Sending…' : seconds > 0 ? `Resend in ${seconds}s` : sent ? 'Resend verification email' : 'Send verification email'}
                </button>
                </>}
                <button type="button" disabled={Boolean(busy)} onClick={() => void act('logout')} className="mt-4 flex min-h-11 w-full items-center justify-center rounded-xl border-t border-white/10 text-sm text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400">{busy === 'logout' ? 'Signing out…' : 'Sign out'}</button>
                <button type="button" disabled={Boolean(busy)} onClick={() => setDeleting(true)} className="mt-2 min-h-11 w-full rounded-xl text-sm text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400">Delete account</button>
            </section>
            {deleting && <AccountDeletionDialog method={user.signupProvider === 'google' ? 'google' : 'password'} onClose={() => setDeleting(false)} onDelete={(password, onProgress) => mockDb.deleteAccount(password, onProgress)} />}
        </main>
    </AuthShell>;
}
