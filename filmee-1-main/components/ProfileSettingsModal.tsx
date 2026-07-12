import React, { useState, useEffect, useCallback } from 'react';
import { X, Loader2, AlertTriangle, CheckCircle, XCircle, Sun, Moon, Link2, Copy, Instagram } from 'lucide-react';
import { TwitterXIcon } from './SocialLinksModal';
import { Modal, ModalContent, Button } from './ui';
import { User } from '../types';
import { mockDb } from '../mockDb';
import { useTheme } from './ThemeContext';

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
    const [displayName, setDisplayName] = useState(user.displayName);
    const [username, setUsername] = useState(user.username);
    const [email, setEmail] = useState(user.email);
    const [bio, setBio] = useState(user.bio || '');
    const [instagramUrl, setInstagramUrl] = useState(user.instagramUrl || '');
    const [twitterUrl, setTwitterUrl] = useState(user.twitterUrl || '');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

    // Username validation state
    const [isCheckingUsername, setIsCheckingUsername] = useState(false);
    const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
    const [usernameMessage, setUsernameMessage] = useState('');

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
            setShowDeleteConfirm(false);
            setUsernameAvailable(null);
            setUsernameMessage('');
        }
    }, [isOpen, user]);

    // Debounced username check
    useEffect(() => {
        const checkUsername = async () => {
            if (!username || username === user.username) {
                setUsernameAvailable(null);
                setUsernameMessage('');
                return;
            }

            if (username.length < 3 || !/^[a-zA-Z0-9_]+$/.test(username)) {
                setUsernameAvailable(false);
                setUsernameMessage('Invalid format (3+ chars, alphanumeric only)');
                return;
            }

            setIsCheckingUsername(true);
            try {
                const isTaken = await mockDb.isUsernameTaken(username);
                if (isTaken) {
                    setUsernameAvailable(false);
                    setUsernameMessage('Username is already taken');
                } else {
                    setUsernameAvailable(true);
                    setUsernameMessage('Username is available');
                }
            } catch (err) {
                console.error("Failed to check username", err);
            } finally {
                setIsCheckingUsername(false);
            }
        };

        const timeoutId = setTimeout(checkUsername, 500);
        return () => clearTimeout(timeoutId);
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
        if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setError('Please enter a valid email address');
            return;
        }
        if (usernameAvailable === false) {
            setError('Please choose a different username');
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
            setError(err.message || 'Failed to update profile');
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
            setError(err.message || 'Failed to delete account');
            setIsLoading(false);
            setShowDeleteConfirm(false);
        }
    };

    if (showDeleteConfirm) {
        return (
            <Modal isOpen={isOpen} onClose={() => setShowDeleteConfirm(false)} className="max-w-md w-full">
                <ModalContent className={`p-6 border ${theme === 'light' ? 'bg-white border-slate-200' : 'bg-[#1e293b] border-slate-700'}`}>
                    <div className="text-center space-y-4">
                        <div className="mx-auto w-12 h-12 bg-red-900/20 rounded-full flex items-center justify-center">
                            <AlertTriangle className="w-6 h-6 text-red-500" />
                        </div>
                        <h3 className={`text-lg font-bold ${theme === 'light' ? 'text-slate-900' : 'text-slate-100'}`}>Delete Account?</h3>
                        <p className={theme === 'light' ? 'text-slate-600' : 'text-slate-400'}>
                            This action cannot be undone. All your data, including posts, comments, and lists will be permanently removed.
                        </p>
                        <div className="flex gap-3 justify-center pt-2">
                            <Button variant="outline" onClick={() => setShowDeleteConfirm(false)} disabled={isLoading} className={`border-slate-700 ${theme === 'light' ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-300 hover:bg-slate-800'}`}>
                                Cancel
                            </Button>
                            <Button
                                variant="destructive"
                                onClick={handleDelete}
                                disabled={isLoading}
                            >
                                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Delete Forever'}
                            </Button>
                        </div>
                    </div>
                </ModalContent>
            </Modal>
        );
    }

    return (
        <Modal isOpen={isOpen} onClose={onClose} className="max-w-md w-full">
            <ModalContent className={`p-0 overflow-hidden border ${theme === 'light' ? 'bg-white border-slate-200' : 'bg-[#1e293b] border-slate-700'}`}>
                <div className={`flex justify-between items-center p-3 border-b ${theme === 'light' ? 'border-slate-200' : 'border-slate-800'}`}>
                    <h3 className={`font-bold text-lg ${theme === 'light' ? 'text-slate-900' : 'text-slate-100'}`}>Edit Profile</h3>
                    <Button variant="ghost" size="icon" onClick={onClose} className={`hover:text-current ${theme === 'light' ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-slate-800'}`}><X className="w-5 h-5" /></Button>
                </div>

                <form onSubmit={handleSave} className="p-3 space-y-3 max-h-[70vh] overflow-y-auto pb-6">
                    {error && (
                        <div className="bg-red-900/20 text-red-400 text-sm p-3 rounded-md border border-red-900/30">
                            {error}
                        </div>
                    )}

                    <div className="space-y-1">
                        <label className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Display Name</label>
                        <input
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            className={`w-full p-1.5 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${theme === 'light' ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-slate-100'}`}
                            placeholder="Your Name"
                        />
                    </div>

                    <div className="space-y-1">
                        <label className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Username</label>
                        <div className="relative">
                            <span className="absolute left-3 top-2.5 text-slate-500">@</span>
                            <input
                                type="text"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                className={`w-full pl-7 p-1.5 border rounded-md focus:outline-none focus:ring-2 ${theme === 'light' ? 'bg-white text-slate-900' : 'bg-slate-800 text-slate-100'} ${usernameAvailable === false
                                    ? 'border-red-500 focus:ring-red-500/50'
                                    : usernameAvailable === true
                                        ? 'border-green-500 focus:ring-green-500/50'
                                        : (theme === 'light' ? 'border-slate-300 focus:ring-blue-500' : 'border-slate-700 focus:ring-blue-500')
                                    }`}
                                placeholder="username"
                            />
                            <div className="absolute right-3 top-2.5">
                                {isCheckingUsername ? (
                                    <Loader2 className="w-5 h-5 text-slate-400 animate-spin" />
                                ) : usernameAvailable === true ? (
                                    <CheckCircle className="w-5 h-5 text-green-500" />
                                ) : usernameAvailable === false ? (
                                    <XCircle className="w-5 h-5 text-red-500" />
                                ) : null}
                            </div>
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Bio</label>
                        <textarea
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            className={`w-full p-1.5 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[60px] resize-none ${theme === 'light' ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-slate-100'}`}
                            placeholder="Tell us about yourself..."
                            maxLength={160}
                        />
                        <p className="text-xs text-slate-500 text-right">{bio.length}/160</p>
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
                        <label className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Email Address</label>
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className={`w-full p-1.5 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${theme === 'light' ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-slate-100'}`}
                            placeholder="your@email.com"
                        />
                        <p className="text-xs text-slate-500">Changing your email will require you to log in again.</p>
                    </div>

                    <div className="space-y-1">
                        <label className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Appearance</label>
                        <div className={`grid grid-cols-2 gap-1 p-0.5 rounded-lg border ${theme === 'light' ? 'bg-slate-100 border-slate-200' : 'bg-slate-900 border-slate-800'}`}>
                            <button
                                type="button"
                                onClick={() => setTheme('light')}
                                className={`flex items-center justify-center gap-2 py-1.5 rounded-md text-xs font-medium transition-all ${theme === 'light'
                                    ? 'bg-white text-blue-600 shadow-sm'
                                    : 'text-slate-400 hover:text-slate-200'
                                    }`}
                            >
                                <Sun className="w-4 h-4" />
                                Light
                            </button>
                            <button
                                type="button"
                                onClick={() => setTheme('dark')}
                                className={`flex items-center justify-center gap-2 py-1.5 rounded-md text-xs font-medium transition-all ${theme === 'dark'
                                    ? 'bg-slate-800 text-blue-400 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                                    }`}
                            >
                                <Moon className="w-4 h-4" />
                                Dark
                            </button>
                        </div>
                    </div>

                    {/* Share Profile Section */}
                    <div className="space-y-1">
                        <label className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Share Profile</label>
                        <div className="flex gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={async () => {
                                    const profileUrl = `https://filmeeapp.com/profile/${user.username}`;
                                    try {
                                        await navigator.clipboard.writeText(profileUrl);
                                        // Show a brief success indicator
                                        const btn = document.getElementById('copy-link-btn');
                                        if (btn) {
                                            btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg><span>Copied!</span>';
                                            setTimeout(() => {
                                                btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg><span>Copy Link</span>';
                                            }, 2000);
                                        }
                                    } catch (err) {
                                        alert('Failed to copy link');
                                    }
                                }}
                                className={`flex-1 h-8 text-xs ${theme === 'light' ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                            >
                                <div id="copy-link-btn" className="flex items-center justify-center gap-1.5">
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copy Link</span>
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
                                className={`flex-1 h-8 text-xs ${theme === 'light' ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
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
                        <label className={`text-xs font-medium ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>Troubleshooting</label>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={async () => {
                                setIsLoading(true);
                                try {
                                    await mockDb.syncUserData(user.id);
                                    alert('Profile data synced successfully!');
                                } catch (e) {
                                    alert('Failed to sync data');
                                } finally {
                                    setIsLoading(false);
                                }
                            }}
                            className={`w-full justify-start h-8 text-xs ${theme === 'light' ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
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
                        >
                            {isLoading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Save Changes'}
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
