import React, { useEffect, useRef, useState } from 'react';
import { Copy, Download, Loader2, Send, X } from 'lucide-react';
import { Button, Modal, ModalContent } from './ui';
import { TwitterXIcon } from './SocialLinksModal';
import { profileShareUrl } from '../utils/profileNavigation';
import { createProfileShareImage } from '../utils/profileShareCard';
import type { ProfileCardData } from '../shared/profileShareCard';

function download(file: File) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url; link.download = file.name; link.rel = 'noopener';
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function ProfileShareSheet({ isOpen, onClose, data }: { isOpen: boolean; onClose: () => void; data: ProfileCardData }) {
    const [prepared, setPrepared] = useState<{ source: ProfileCardData; file: File; url: string } | null>(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [working, setWorking] = useState(false);
    const [retry, setRetry] = useState(0);
    const actionLock = useRef(false);
    const generation = useRef(0);
    const link = profileShareUrl(undefined, data.username);
    const current = prepared?.source === data ? prepared : null;

    useEffect(() => {
        const version = ++generation.current;
        setPrepared(null); setError(''); setNotice(''); setWorking(false);
        if (!isOpen) return;
        let active = true;
        let url = '';
        void createProfileShareImage(data).then(blob => {
            if (!active) return;
            url = URL.createObjectURL(blob);
            const name = data.username.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 64) || 'profile';
            setPrepared({ source: data, file: new File([blob], `filmee-${name}-profile.png`, { type: 'image/png' }), url });
        }).catch(() => { if (active) setError('We could not create the card. Try again. Your profile link still works.'); });
        return () => { active = false; if (generation.current === version) generation.current++; if (url) URL.revokeObjectURL(url); };
    }, [isOpen, data, retry]);

    const imageAction = async (save: boolean) => {
        if (!current || actionLock.current) return;
        actionLock.current = true;
        const version = generation.current;
        setWorking(true); setError(''); setNotice('');
        try {
            const files = [current.file];
            const canShare = typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || navigator.canShare({ files }));
            const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
            if (canShare && (!save || appleMobile)) {
                // The file is ready before the tap, so iOS retains user activation.
                await navigator.share({ files, title: `${data.displayName} on FILMEE`, ...(!save ? { text: 'My FILMEE profile', url: link } : {}) });
                if (generation.current === version) setNotice('Profile card sent to the share sheet.');
            } else {
                download(current.file);
                if (generation.current === version) setNotice('Profile card downloaded. Attach it to your post on X, Instagram or another app.');
            }
        } catch (failure) {
            if (generation.current === version && !(failure && typeof failure === 'object' && 'name' in failure && failure.name === 'AbortError')) setError('Sharing could not open. Use Download image to save and attach the card.');
        } finally { actionLock.current = false; if (generation.current === version) setWorking(false); }
    };

    return <Modal isOpen={isOpen} onClose={onClose} ariaLabel="Share profile card" className="w-full max-w-lg">
        <ModalContent className="flex max-h-[calc(var(--visual-viewport-height,100dvh)-2rem)] flex-col overflow-hidden rounded-3xl border border-border bg-card">
            <header className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
                <h2 className="text-lg font-bold text-foreground">Share your profile</h2>
                <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close profile share"><X className="h-5 w-5"/></Button>
            </header>
            <div className="min-h-0 overflow-y-auto p-4" data-modal-scroll>
                <div className="mx-auto aspect-[15/16] w-full max-w-[18rem] overflow-hidden rounded-2xl border border-border bg-[#09090b]">
                    {current ? <img src={current.url} alt={`Profile card for @${data.username}`} className="h-full w-full object-contain"/> : <div className="flex h-full items-center justify-center text-muted-foreground">{error ? <Button variant="outline" onClick={() => setRetry(value => value + 1)}>Retry card</Button> : <Loader2 className="h-6 w-6 animate-spin" aria-label="Creating profile card"/>}</div>}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                    <Button type="button" disabled={!current || working} onClick={() => void imageAction(false)} className="min-h-11 gap-2"><Send className="h-4 w-4"/>Share image</Button>
                    <Button type="button" variant="outline" disabled={!current || working} onClick={() => void imageAction(true)} className="min-h-11 gap-2"><Download className="h-4 w-4"/>Download image</Button>
                    <Button type="button" variant="outline" onClick={async () => {
                        try { await navigator.clipboard.writeText(link); setNotice('Profile link copied.'); setError(''); }
                        catch { setError('We could not copy the link. Select the profile address below to copy it.'); }
                    }} className="min-h-11 gap-2"><Copy className="h-4 w-4"/>Copy link</Button>
                    <Button type="button" variant="outline" onClick={() => window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent('Check out my movie profile on Filmee! 🎬🍿')}&url=${encodeURIComponent(link)}`, '_blank', 'noopener,noreferrer,width=550,height=420')} className="min-h-11 gap-2"><TwitterXIcon className="h-4 w-4"/>Share link on X</Button>
                </div>
                <p className="mt-3 break-all select-all text-xs text-foreground">{link}</p>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Share image sends the card to supported apps. On iPhone, choose Save Image in the share sheet to keep it in Photos. To post the card on X, share the image to X or download and attach it. Link previews depend on the platform and may take time to refresh.</p>
                {notice && <p role="status" className="mt-3 text-sm text-foreground">{notice}</p>}
                {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
            </div>
        </ModalContent>
    </Modal>;
}
