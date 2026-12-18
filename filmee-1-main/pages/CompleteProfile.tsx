import {personalDestination} from '../utils/personalIntent';
import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Camera, Loader2 } from 'lucide-react';
import { useAuth, AuthLoadingScreen } from '../components/AuthProvider';
import { AuthShell } from '../components/AuthShell';
import { Logo } from '../components/Logo';
import { Button, Input } from '../components/ui';
import { ImageCropperModal } from '../components/ImageCropperModal';
import { AccountDeletionDialog } from '../components/AccountDeletionDialog';
import { mockDb } from '../mockDb';
import { needsProfileSetup, safeAuthDestination } from '../utils/profileSetup';
import { getUserFacingError } from '../utils/userFacingError';
import { confirmPredictAuthentication, predictAuthDestination } from '../utils/predictDraft';
import { confirmInterestAuthentication, interestAuthDestination } from '../utils/interestIntent';

export default function CompleteProfile() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as { returnTo?: unknown; from?: unknown } | null;
  const destination = safeAuthDestination(state?.returnTo ?? state?.from ?? personalDestination() ?? predictAuthDestination() ?? interestAuthDestination());
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [photoUrl, setPhotoUrl] = useState(user?.profileImageUrl ?? '');
  const [photo, setPhoto] = useState<Blob>();
  const [removePhoto, setRemovePhoto] = useState(false);
  const [cropSource, setCropSource] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState('');
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const pending = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDisplayName(user?.displayName ?? ''); setUsername(user?.username ?? '');
    setPhotoUrl(user?.profileImageUrl ?? ''); setPhoto(undefined); setRemovePhoto(false); setPhotoFailed(false);
  }, [user?.id]);
  useEffect(() => {
    if (!loading && user && !needsProfileSetup(user) && !busy && !exiting) {
      confirmPredictAuthentication(); confirmInterestAuthentication(user.id);
      navigate(destination, { replace: true });
    }
  }, [loading, user, busy, exiting, destination, navigate]);
  useEffect(() => {
    let active = true;
    const name = username.trim().toLowerCase();
    setUsernameStatus(''); setCheckingUsername(false);
    if (name === user?.username || !/^[a-z0-9_]{3,30}$/.test(name)) return;
    setCheckingUsername(true);
    const timer = setTimeout(() => {
      void mockDb.isUsernameTaken(name).then(taken => {
        if (active) setUsernameStatus(taken ? 'That username is taken.' : 'Username available');
      }).catch(() => { if (active) setUsernameStatus('We’ll check availability when you save.'); })
        .finally(() => { if (active) setCheckingUsername(false); });
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [username, user?.username]);

  if (loading) return <AuthLoadingScreen />;
  if (!user && exiting) return <AuthLoadingScreen />;
  // The public route cache resets when identity clears during sign-out/deletion.
  // A remounted setup screen must send that signed-out visitor to the landing page.
  if (!user) return <Navigate to="/" replace />;

  const choosePhoto = (file?: File) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { setError('Choose a JPG, PNG, WebP or GIF photo.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Choose a photo up to 5 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => { setError(''); setCropSource(String(reader.result)); };
    reader.onerror = () => setError('We could not read that photo. Please try another.');
    reader.readAsDataURL(file);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending.current || exiting) return;
    pending.current = true; setBusy(true); setError('');
    try {
      const completed = await mockDb.completeGoogleProfile({ displayName, username, photo, removePhoto });
      confirmPredictAuthentication(); confirmInterestAuthentication(completed.id);
      navigate(destination, { replace: true });
    } catch (failure) {
      setError(getUserFacingError(failure, 'We could not save your profile. Your choices are still here—please try again.'));
    } finally { pending.current = false; setBusy(false); }
  };

  return <AuthShell className="min-h-dvh px-5 py-8 sm:py-12">
    <main className="mx-auto w-full max-w-md">
      <Logo className="mb-7 text-xl" />
      <h1 className="text-3xl font-bold tracking-tight">Make your profile yours.</h1>
      <p className="mt-3 text-sm text-slate-400">Choose the name, username and photo people will see on Filmee.</p>
      <form className="mt-7 space-y-5" onSubmit={save}>
        <div>
          <button type="button" disabled={busy || exiting} aria-label="Choose a profile photo" onClick={() => fileInput.current?.click()}
            className="relative grid h-24 w-24 place-items-center overflow-hidden rounded-full border border-white/20 bg-white/5">
            {photoUrl && !photoFailed ? <img src={photoUrl} alt="Profile preview" onError={() => setPhotoFailed(true)} className="h-full w-full object-cover" /> : <Camera className="h-7 w-7 text-slate-400" />}
          </button>
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-label="Upload profile photo" className="hidden"
            onChange={event => { choosePhoto(event.target.files?.[0]); event.target.value = ''; }} />
          <div className="mt-2 flex items-center gap-3 text-xs text-slate-400">
            <span>Photo optional · Up to 5 MB</span>
            {photoUrl && <button type="button" disabled={busy || exiting} className="min-h-10 underline" onClick={() => { setPhotoUrl(''); setPhoto(undefined); setRemovePhoto(true); }}>Remove photo</button>}
          </div>
        </div>
        <label className="block text-sm font-semibold" htmlFor="profile-name">Profile name
          <Input id="profile-name" value={displayName} onChange={event => setDisplayName(event.target.value)} maxLength={60} required disabled={busy || exiting}
            autoComplete="nickname" className="mt-2 h-12 text-base" />
        </label>
        <div>
          <label className="block text-sm font-semibold" htmlFor="profile-username">Username</label>
          <Input id="profile-username" value={username} onChange={event => setUsername(event.target.value.toLowerCase().replace(/^@/, ''))} required
            minLength={3} maxLength={30} pattern="[a-z0-9_]{3,30}" disabled={busy || exiting} autoComplete="username" autoCapitalize="none" spellCheck={false}
            aria-describedby="profile-username-status" className="mt-2 h-12 text-base" />
          <p id="profile-username-status" aria-live="polite" className="mt-2 text-xs text-slate-400">{checkingUsername ? 'Checking username…' : usernameStatus || '3–30 letters, numbers, or underscores.'}</p>
        </div>
        {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
        <Button type="submit" disabled={busy || exiting || checkingUsername || usernameStatus === 'That username is taken.'} aria-busy={busy} className="min-h-12 w-full">
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{busy ? 'Saving your profile…' : 'Continue to Filmee'}
        </Button>
      </form>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-400">
        <button type="button" disabled={busy || exiting} className="min-h-11 underline" onClick={() => {
          setExiting(true);
          void mockDb.logout().then(() => navigate('/', { replace: true })).catch(() => { setExiting(false); setError('We could not sign you out. Please try again.'); });
        }}>Sign out</button>
        <button type="button" disabled={busy || exiting} className="min-h-11 underline" onClick={() => setDeleting(true)}>Delete account</button>
      </div>
    </main>
    {cropSource && <ImageCropperModal isOpen imageSrc={cropSource} onClose={() => setCropSource('')} onCropComplete={async blob => {
      const reader = new FileReader(); reader.onload = () => { setPhotoUrl(String(reader.result)); setPhotoFailed(false); }; reader.readAsDataURL(blob);
      setPhoto(blob); setRemovePhoto(false); setCropSource('');
    }} />}
    {deleting && <AccountDeletionDialog method="google" onClose={() => setDeleting(false)} onDelete={async (password, progress) => {
      setExiting(true);
      try { await mockDb.deleteAccount(password, progress); navigate('/', { replace: true }); }
      catch (failure) { setExiting(false); throw failure; }
    }} />}
  </AuthShell>;
}
