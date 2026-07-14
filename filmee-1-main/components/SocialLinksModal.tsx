import React, { useState, useEffect } from 'react';
import { X, Loader2, Instagram } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { useTheme } from './ThemeContext';
import { getUserFacingError } from '../utils/userFacingError';

// Twitter/X icon component (lucide doesn't have the X logo)
const TwitterXIcon = ({ className }: { className?: string }) => (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
);

interface SocialLinksModalProps {
    isOpen: boolean;
    onClose: () => void;
    instagramUrl?: string;
    twitterUrl?: string;
    onSave: (instagramUrl: string, twitterUrl: string) => Promise<void>;
}

export function SocialLinksModal({ isOpen, onClose, instagramUrl = '', twitterUrl = '', onSave }: SocialLinksModalProps) {
    const { theme } = useTheme();
    const [instagram, setInstagram] = useState(instagramUrl);
    const [twitter, setTwitter] = useState(twitterUrl);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');

    // Reset state when modal opens
    useEffect(() => {
        if (isOpen) {
            setInstagram(instagramUrl);
            setTwitter(twitterUrl);
            setError('');
        }
    }, [isOpen, instagramUrl, twitterUrl]);

    const validateUrl = (url: string, platform: 'instagram' | 'twitter'): boolean => {
        if (!url) return true; // Empty is valid (optional field)

        const trimmedUrl = url.trim();
        if (!trimmedUrl) return true;

        // Accept just usernames (without full URL)
        if (!trimmedUrl.includes('/') && !trimmedUrl.includes('.')) {
            return true; // Simple username like "johndoe"
        }

        // Validate full URLs
        try {
            const urlObj = new URL(trimmedUrl.startsWith('http') ? trimmedUrl : `https://${trimmedUrl}`);
            if (platform === 'instagram') {
                return urlObj.hostname.includes('instagram.com');
            } else {
                return urlObj.hostname.includes('twitter.com') || urlObj.hostname.includes('x.com');
            }
        } catch {
            return false;
        }
    };

    const formatUrl = (url: string, platform: 'instagram' | 'twitter'): string => {
        if (!url) return '';

        const trimmedUrl = url.trim();
        if (!trimmedUrl) return '';

        // If it's just a username, convert to full URL
        if (!trimmedUrl.includes('/') && !trimmedUrl.includes('.')) {
            const username = trimmedUrl.replace('@', '');
            if (platform === 'instagram') {
                return `https://instagram.com/${username}`;
            } else {
                return `https://x.com/${username}`;
            }
        }

        // If URL doesn't start with http, add https://
        if (!trimmedUrl.startsWith('http')) {
            return `https://${trimmedUrl}`;
        }

        return trimmedUrl;
    };

    const handleSave = async () => {
        setError('');

        if (!validateUrl(instagram, 'instagram')) {
            setError('Please enter a valid Instagram URL or username');
            return;
        }

        if (!validateUrl(twitter, 'twitter')) {
            setError('Please enter a valid Twitter/X URL or username');
            return;
        }

        setIsLoading(true);
        try {
            const formattedInstagram = formatUrl(instagram, 'instagram');
            const formattedTwitter = formatUrl(twitter, 'twitter');
            await onSave(formattedInstagram, formattedTwitter);
            onClose();
        } catch (err: any) {
            setError(getUserFacingError(err, 'We could not save those links. Please try again.'));
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} className="max-w-md w-full">
            <ModalContent className={`p-0 overflow-hidden border ${theme === 'light' ? 'bg-white border-slate-200' : 'bg-[#1e293b] border-slate-700'}`}>
                <div className={`flex justify-between items-center p-4 border-b ${theme === 'light' ? 'border-slate-200' : 'border-slate-800'}`}>
                    <h3 className={`font-bold text-lg ${theme === 'light' ? 'text-slate-900' : 'text-slate-100'}`}>Social Links</h3>
                    <Button variant="ghost" size="icon" onClick={onClose} className={`hover:text-current ${theme === 'light' ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-slate-800'}`}>
                        <X className="w-5 h-5" />
                    </Button>
                </div>

                <div className="p-4 space-y-4">
                    {error && (
                        <div className="bg-red-900/20 text-red-400 text-sm p-3 rounded-md border border-red-900/30">
                            {error}
                        </div>
                    )}

                    <div className="space-y-2">
                        <label className={`text-sm font-medium flex items-center gap-2 ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>
                            <Instagram className="w-4 h-4 text-pink-500" />
                            Instagram
                        </label>
                        <input
                            type="text"
                            value={instagram}
                            onChange={(e) => setInstagram(e.target.value)}
                            className={`w-full p-2.5 border rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500/50 ${theme === 'light' ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-slate-100'}`}
                            placeholder="username or https://instagram.com/username"
                        />
                        <p className={`text-xs ${theme === 'light' ? 'text-slate-500' : 'text-slate-400'}`}>
                            Enter your Instagram username or full profile URL
                        </p>
                    </div>

                    <div className="space-y-2">
                        <label className={`text-sm font-medium flex items-center gap-2 ${theme === 'light' ? 'text-slate-700' : 'text-slate-300'}`}>
                            <TwitterXIcon className="w-4 h-4" />
                            Twitter / X
                        </label>
                        <input
                            type="text"
                            value={twitter}
                            onChange={(e) => setTwitter(e.target.value)}
                            className={`w-full p-2.5 border rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/50 ${theme === 'light' ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-800 border-slate-700 text-slate-100'}`}
                            placeholder="username or https://x.com/username"
                        />
                        <p className={`text-xs ${theme === 'light' ? 'text-slate-500' : 'text-slate-400'}`}>
                            Enter your Twitter/X username or full profile URL
                        </p>
                    </div>

                    <Button
                        onClick={handleSave}
                        variant="primary"
                        className="w-full mt-4"
                        disabled={isLoading}
                    >
                        {isLoading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Save Links'}
                    </Button>
                </div>
            </ModalContent>
        </Modal>
    );
}

export { TwitterXIcon };
