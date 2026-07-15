import React, { useState, useEffect, useRef } from 'react';
import { X, Loader2, AlertTriangle, CheckCircle, XCircle, Sun, Moon, Copy, Download, Instagram } from 'lucide-react';
import { TwitterXIcon } from './SocialLinksModal';
import { Modal, ModalContent, Button } from './ui';
import { User } from '../types';
import { mockDb } from '../mockDb';
import { useTheme } from './ThemeContext';
import { usePwa } from './PwaProvider';
import { getUserFacingError } from '../utils/userFacingError';

interface ProfileSettingsModalProps {
    isOpen: boolean;
    onClose: () => void;
    user: User;
    onSave: (
        displayName: string,
        username: string,
        email: string,
        bio: string,
        instagramUrl: string,
        twitterUrl: string,
    ) => Promise<void>;
    onDeleteAccount: () => Promise<void>;
}

type SocialPlatform = 'instagram' | 'twitter';

const formatSocialUrl = (value: string, platform: SocialPlatform): string | null => {
    const trimmed = value.trim();
    if (!trimmed) return '';

    if (/^@?[a-zA-Z0-9._]+$/.test(trimmed)) {
        const handle = trimmed.replace(/^@/, '');
        return platform === 'instagram'
            ? `https://instagram.com/${handle}`
            : `https://x.com/${handle}`;
    }

    try {
        const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
        const hostname = parsed.hostname.toLowerCase();
        const validHost = platform === 'instagram'
            ? hostname === 'instagram.com' || hostname.endsWith('.instagram.com')
            : hostname === 'x.com' || hostname.endsWith('.x.com') || hostname === 'twitter.com' || hostname.endsWith('.twitter.com');

        return validHost ? parsed.toString() : null;
    } catch {
        return null;
    }
};

export function ProfileSettingsModal({ isOpen, onClose, user, onSave, onDeleteAccount }: ProfileSettingsModalProps) {
    const { theme, setTheme } = useTheme();
    const { installIssue, installState, requestInstall } = usePwa();
    const [displayName, setDisplayName] = useState(user.displayName);
    const [username, setUsername] = useState(user.username);
    const [email, setEmail] = useState(user.email);
    const [bio, setBio] = useState(user.bio || '');
    const [instagramUrl, setInstagramUrl] = useState(user.instagramUrl || '');
    const [twitterUrl, setTwitterUrl] = useState(user.twitterUrl || '');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [isCopied, setIsCopied] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

    // Username validation state
    const [isCheckingUsername, setIsCheckingUsername] = useState(false);
    const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
    const [usernameMessage, setUsernameMessage] = useState('');
    const usernameCheckRequestRef = useRef(0);

    // Reset state when modal opens
    useEffect(() => {
        if (isOpen) {
            setDisplayName(user.displayName);
            setUsername(user.username);
            setEmail(user.email);
            setBio(user.bio || '');
            setInstagramUrl(user.instagramUrl || '');
            setTwitterUrl(user.twitterUrl || '');
            setError('');
            setNotice('');
            setIsCopied(false);
            setShowDeleteConfirm(false);
            setUsernameAvailable(null);
            setUsernameMessage('');
        }
    }, [isOpen, user]);

    // Debounced username check
    useEffect(() => {
        const requestId = ++usernameCheckRequestRef.current;
        let active = true;

        if (!username || username === user.username) {
            setIsCheckingUsername(false);
            setUsernameAvailable(null);
            setUsernameMessage('');
            return () => {
                active = false;
            };
        }

        if (username.length < 3 || !/^[a-zA-Z0-9_]+$/.test(username)) {
            setIsCheckingUsername(false);
            setUsernameAvailable(false);
            setUsernameMessage('Use at least 3 letters, numbers, or underscores');
            return () => {
                active = false;
            };
        }

        setIsCheckingUsername(true);

        const checkUsername = async () => {
            try {
                const isTaken = await mockDb.isUsernameTaken(username);
                if (!active || requestId !== usernameCheckRequestRef.current) return;
                if (isTaken) {
                    setUsernameAvailable(false);
                    setUsernameMessage('Username is already taken');
                } else {
                    setUsernameAvailable(true);
                    setUsernameMessage('Username is available');
                }
            } catch (err) {
                if (!active || requestId !== usernameCheckRequestRef.current) return;
                console.error("Failed to check username", err);
                setUsernameAvailable(null);
                setUsernameMessage('We could not check availability. You can still try saving.');
            } finally {
                if (active && requestId === usernameCheckRequestRef.current) {
                    setIsCheckingUsername(false);
                }
            }
        };

        const timeoutId = setTimeout(checkUsername, 500);
        return () => {
            active = false;
            clearTimeout(timeoutId);
        };
    }, [username, user.username]);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        // Validation
        if (!displayName.trim()) {
            setError('Display name cannot be empty');
            return;
        }
        if (!username.trim() || username.length < 3) {
            setError('Username must be at least 3 characters');
            return;
        }
        if (!/^[a-zA-Z0-9_]+$/.test(username)) {
            setError('Username can only contain letters, numbers, and underscores');
            return;
        }
        if (isCheckingUsername) {
            setError('Please wait while we check that username');
            return;
        }
        if (usernameAvailable === false) {
            setError(usernameMessage || 'Choose an available username');
            return;
        }
        if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setError('Please enter a valid email address');
            return;
        }
        const formattedInstagramUrl = formatSocialUrl(instagramUrl, 'instagram');
        if (formattedInstagramUrl === null) {
            setError('Please enter a valid Instagram URL or username');
            return;
        }

        const formattedTwitterUrl = formatSocialUrl(twitterUrl, 'twitter');
        if (formattedTwitterUrl === null) {
            setError('Please enter a valid X URL or username');
            return;
        }

        setIsLoading(true);
        try {
            await onSave(displayName, username, email, bio, formattedInstagramUrl, formattedTwitterUrl);
            onClose();
        } catch (err: any) {
            setError(getUserFacingError(err, 'We could not update your profile. Please try again.'));
        } finally {
            setIsLoading(false);
        }
    };

    const handleDelete = async () => {
        setIsLoading(true);
        try {
            await onDeleteAccount();
            // No need to close, user will be redirected
        } catch (err: any) {
            setError(getUserFacingError(err, 'We could not delete your account. Please try again.'));
            setIsLoading(false);
            setShowDeleteConfirm(false);
        }
    };

    const handleInstall = async () => {
        setError('');
        try {
            await requestInstall();
        } catch {
            setError('Filmee could not open the install prompt. Use your browser menu and choose Add to Home Screen.');
        }
    };

    const handleCopyProfile = async () => {
        const profileUrl = `https://filmeeapp.com/profile/${user.username}`;
        setError('');
        try {
            await navigator.clipboard.writeText(profileUrl);
            setIsCopied(true);
            setNotice('Profile link copied.');
            window.setTimeout(() => setIsCopied(false), 2000);
        } catch {
            setError('We could not copy the link. You can copy it from your browser address bar.');
        }
    };

    const handleSync = async () => {
        setError('');
        setNotice('');
        setIsLoading(true);
        try {
            await mockDb.syncUserData(user.id);
            setNotice('Profile data is up to date.');
        } catch {
            setError('Profile data could not be synced. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };

    if (showDeleteConfirm) {
        return (
            <Modal isOpen={isOpen} onClose={() => setShowDeleteConfirm(false)} closeDisabled={isLoading} ariaLabel="Delete account confirmation" className="max-w-md w-full">
                <ModalContent className={`p-6 border ${theme === 'light' ? 'bg-white border-slate-200' : 'bg-[#1e293b] border-slate-700'}`}>
                    <div className="text-center space-y-4">
                        <div className="mx-auto w-12 h-12 bg-red-900/20 rounded-full flex items-center justify-center">
                            <AlertTriangle className="w-6 h-6 text-red-500" aria-hidden="true" />
                        </div>
                        <h3 className={`text-lg font-bold ${theme === 'light' ? 'text-slate-900' : 'text-slate-100'}`}>Delete account?</h3>
                        <p className={theme === 'light' ? 'text-slate-600' : 'text-slate-400'}>
                            Your profile, posts, comments, reviews, movie lists, and notifications will be permanently removed. This cannot be undone.
                        </p>
                        <div className="flex gap-3 justify-center pt-2">
                            <Button variant="outline" onClick={() => setShowDeleteConfirm(false)} disabled={isLoading} className={`border-slate-700 ${theme === 'light' ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-300 hover:bg-slate-800'}`}>
                                Cancel
                            </Button>
                            <Button
                                variant="destructive"
                                onClick={handleDelete}
                                disabled={isLoading}
                                aria-busy={isLoading}
                            >
                                {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                                {isLoading ? 'Deleting account...' : 'Delete account'}
                            </Button>
                        </div>
                    </div>
                </ModalContent>
            </Modal>
        );
    }

    return (
        <Modal isOpen={isOpen} onClose={onClose} closeDisabled={isLoading} ariaLabel="Edit profile settings" className="max-w-md w-full">
            <ModalContent className={`p-0 overflow-hidden border ${theme === 'light' ? 'bg-white border-slate-200' : 'bg-[#1e293b] border-slate-700'}`}>
                <div className={`flex justify-between items-center p-3 border-b ${theme === 'light' ? 'border-slate-200' : 'border-slate-800'}`}>
                    <h3 className={`font-bold text-lg ${theme === 'light' ? 'text-slate-900' : 'text-slate-100'}`}>Edit Profile</h3>
                    <Button type="button" variant="ghost" size="icon" onClick={onClose} disabled={isLoading} aria-label="Close profile settings" className={`hover:text-current ${theme === 'light' ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-slate-800'}`}><X className="w-5 h-5" aria-hidden="true" /></Button>
                </div>

                <form onSubmit={handleSave} className="p-3 space-y-3 max-h-[70vh] overflow-y-auto pb-6">
                    {error && (
                        <div role="alert" className="bg-red-900/20 text-red-400 text-sm p-3 rounded-md border border-red-900/30">
                            {error}
                        </div>
                    )}
                    {notice && (
                        <div role="status" className="rounded-md border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-500">
                            {notice}
                        </div>
                    )}

                    <div className="space-y-1">
                        <label htmlFor="profile-display-name" className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Display name</label>
                        <input
                            id="profile-display-name"
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            className={`min-h-11 w-full p-1.5 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${theme === 'light' ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-slate-100'}`}
                            placeholder="Your Name"
                        />
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="profile-username" className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Username</label>
                        <div className="relative">
                            <span className="absolute left-3 top-2.5 text-slate-500" aria-hidden="true">@</span>
                            <input
                                id="profile-username"
                                type="text"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                className={`min-h-11 w-full pl-7 p-1.5 border rounded-md focus:outline-none focus:ring-2 ${theme === 'light' ? 'bg-white text-slate-900' : 'bg-slate-800 text-slate-100'} ${usernameAvailable === false
                                    ? 'border-red-500 focus:ring-red-500/50'
                                    : usernameAvailable === true
                                        ? 'border-green-500 focus:ring-green-500/50'
                                        : (theme === 'light' ? 'border-slate-300 focus:ring-blue-500' : 'border-slate-700 focus:ring-blue-500')
                                    }`}
                                placeholder="username"
                                aria-describedby="profile-username-status"
                                aria-invalid={usernameAvailable === false}
                            />
                            <div className="absolute right-3 top-2.5" aria-hidden="true">
                                {isCheckingUsername ? (
                                    <Loader2 className="w-5 h-5 text-slate-400 animate-spin" />
                                ) : usernameAvailable === true ? (
                                    <CheckCircle className="w-5 h-5 text-green-500" />
                                ) : usernameAvailable === false ? (
                                    <XCircle className="w-5 h-5 text-red-500" />
                                ) : null}
                            </div>
                        </div>
                        <p
                            id="profile-username-status"
                            role="status"
                            aria-live="polite"
                            className={`min-h-4 text-xs ${usernameAvailable === false ? 'text-red-500' : usernameAvailable === true ? 'text-green-500' : 'text-slate-500'}`}
                        >
                            {isCheckingUsername ? 'Checking username...' : usernameMessage}
                        </p>
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="profile-bio" className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Bio</label>
                        <textarea
                            id="profile-bio"
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            className={`w-full p-2.5 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[80px] resize-none ${theme === 'light' ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-slate-100'}`}
                            placeholder="Tell us about yourself..."
                            maxLength={160}
                            aria-describedby="profile-bio-count"
                        />
                        <p id="profile-bio-count" className="text-xs text-slate-500 text-right">{bio.length}/160 characters</p>
                    </div>

                    <fieldset className={`space-y-3 rounded-xl border p-3 ${theme === 'light' ? 'border-slate-200' : 'border-slate-700'}`}>
                        <legend className={`px-1 text-xs font-semibold ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Social profiles</legend>
                        <div className="space-y-1">
                            <label htmlFor="profile-instagram" className={`flex items-center gap-2 text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>
                                <Instagram className="h-4 w-4" aria-hidden="true" />
                                Instagram
                            </label>
                            <input
                                id="profile-instagram"
                                type="text"
                                inputMode="url"
                                value={instagramUrl}
                                onChange={(event) => setInstagramUrl(event.target.value)}
                                className={`min-h-11 w-full rounded-md border px-3 text-base focus:outline-none focus:ring-2 focus:ring-blue-500 ${theme === 'light' ? 'border-slate-300 bg-white text-slate-900' : 'border-slate-700 bg-slate-800 text-slate-100'}`}
                                placeholder="Username or Instagram URL"
                                autoComplete="url"
                            />
                        </div>
                        <div className="space-y-1">
                            <label htmlFor="profile-x" className={`flex items-center gap-2 text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>
                                <TwitterXIcon className="h-4 w-4" />
                                X
                            </label>
                            <input
                                id="profile-x"
                                type="text"
                                inputMode="url"
                                value={twitterUrl}
                                onChange={(event) => setTwitterUrl(event.target.value)}
                                className={`min-h-11 w-full rounded-md border px-3 text-base focus:outline-none focus:ring-2 focus:ring-blue-500 ${theme === 'light' ? 'border-slate-300 bg-white text-slate-900' : 'border-slate-700 bg-slate-800 text-slate-100'}`}
                                placeholder="Username or X URL"
                                autoComplete="url"
                            />
                        </div>
                        <p className="text-xs text-slate-500">Only configured profiles appear on your public profile.</p>
                    </fieldset>

                    <div className="space-y-1">
                        <label htmlFor="profile-email" className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Email address</label>
                        <input
                            id="profile-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className={`min-h-11 w-full p-1.5 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${theme === 'light' ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-slate-100'}`}
                            placeholder="your@email.com"
                            aria-describedby="profile-email-help"
                        />
                        <p id="profile-email-help" className="text-xs text-slate-500">Changing your email will require you to log in again.</p>
                    </div>

                    <fieldset className="space-y-1">
                        <legend className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Appearance</legend>
                        <div className={`grid grid-cols-2 gap-1 p-0.5 rounded-lg border ${theme === 'light' ? 'bg-slate-100 border-slate-200' : 'bg-slate-900 border-slate-800'}`}>
                            <button
                                type="button"
                                onClick={() => setTheme('light')}
                                aria-pressed={theme === 'light'}
                                className={`flex min-h-11 items-center justify-center gap-2 py-1.5 rounded-md text-xs font-medium transition-all ${theme === 'light'
                                    ? 'bg-white text-blue-600 shadow-sm'
                                    : 'text-slate-400 hover:text-slate-200'
                                    }`}
                            >
                                <Sun className="w-4 h-4" aria-hidden="true" />
                                Light
                            </button>
                            <button
                                type="button"
                                onClick={() => setTheme('dark')}
                                aria-pressed={theme === 'dark'}
                                className={`flex min-h-11 items-center justify-center gap-2 py-1.5 rounded-md text-xs font-medium transition-all ${theme === 'dark'
                                    ? 'bg-slate-800 text-blue-400 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                                    }`}
                            >
                                <Moon className="w-4 h-4" aria-hidden="true" />
                                Dark
                            </button>
                        </div>
                    </fieldset>

                    <div className="space-y-1">
                        <h4 className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Filmee app</h4>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => void handleInstall()}
                            disabled={installState === 'installed'}
                            className={`h-11 w-full justify-start gap-2 text-xs ${theme === 'light' ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                        >
                            <Download className="h-4 w-4" aria-hidden="true" />
                            {installState === 'installed'
                                ? 'Filmee is installed'
                                : installIssue
                                    ? 'Check installation setup'
                                : installState === 'ios-instructions'
                                    ? 'Add Filmee to Home Screen'
                                    : 'Install Filmee'}
                        </Button>
                        <p className="text-xs text-slate-500">
                            {installIssue
                                ? 'The full-screen app requires the production HTTPS address. Local HTTP links only create browser shortcuts.'
                                : 'Launch Filmee full-screen from your phone, without the browser toolbar.'}
                        </p>
                    </div>

                    {/* Share Profile Section */}
                    <div className="space-y-1">
                        <h4 className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Share profile</h4>
                        <div className="flex gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => void handleCopyProfile()}
                                className={`h-11 flex-1 text-xs ${theme === 'light' ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                            >
                                <div className="flex items-center justify-center gap-1.5">
                                    {isCopied
                                        ? <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                        : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                                    <span>{isCopied ? 'Copied' : 'Copy Link'}</span>
                                </div>
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    const profileUrl = `https://filmeeapp.com/profile/${user.username}`;
                                    const tweetText = `Check out my movie profile on Filmee! 🎬🍿`;
                                    const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(profileUrl)}`;
                                    window.open(twitterUrl, '_blank', 'noopener,noreferrer,width=550,height=420');
                                }}
                                className={`h-11 flex-1 text-xs ${theme === 'light' ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                            >
                                <div className="flex items-center justify-center gap-1.5">
                                    <TwitterXIcon className="w-3.5 h-3.5" />
                                    <span>Share on X</span>
                                </div>
                            </Button>
                        </div>
                        <p className="text-xs text-slate-500">Share your profile on social media. A preview card with your photo and stats will appear!</p>
                    </div>

                    <div className="space-y-1">
                        <h4 className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Troubleshooting</h4>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => void handleSync()}
                            className={`h-11 w-full justify-start text-xs ${theme === 'light' ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                        >
                            <div className="flex items-center gap-2">
                                <Loader2 className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                                <span>Sync Profile Data</span>
                            </div>
                        </Button>
                        <p className="text-xs text-slate-500">Use this if your Dialogs or reviews show an old username or avatar.</p>
                    </div>

                    <div className="pt-2 pb-4 flex flex-col gap-2">
                        <Button
                            type="submit"
                            variant="primary"
                            className="w-full min-h-[44px]"
                            disabled={isLoading || usernameAvailable === false || isCheckingUsername}
                            aria-busy={isLoading}
                        >
                            {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                            {isLoading ? 'Working...' : 'Save changes'}
                        </Button>

                        <button
                            type="button"
                            onClick={() => setShowDeleteConfirm(true)}
                            className="text-red-400 text-sm font-medium hover:underline text-center py-3"
                        >
                            Delete Account
                        </button>
                    </div>
                </form>
            </ModalContent>
        </Modal >
    );
}
