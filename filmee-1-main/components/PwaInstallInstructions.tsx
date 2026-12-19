import React, { useState } from 'react';
import { Compass, Download, MoreVertical, Share, Smartphone, ToggleRight } from 'lucide-react';
import { Logo } from './Logo';

export function isAppleMobileBrowser() {
    if (typeof navigator === 'undefined') return false;
    const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || '';
    return /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(platform) && navigator.maxTouchPoints > 1);
}

/** Shared visual instructions for the tutorial and Settings installation help. */
export function PwaInstallInstructions({ compact = false }: { compact?: boolean }) {
    const [platform, setPlatform] = useState<'ios' | 'android'>(() => /Android/.test(navigator.userAgent) ? 'android' : 'ios');
    const listClass = compact ? 'mt-3 space-y-2 text-sm font-semibold text-foreground' : 'mt-5 space-y-3 text-sm font-semibold text-foreground';
    const itemClass = `flex items-center gap-3 rounded-xl border border-border bg-muted/45 ${compact ? 'p-2.5' : 'p-3'}`;
    const iconClass = `grid shrink-0 place-items-center rounded-lg bg-primary/12 text-primary ${compact ? 'h-8 w-8' : 'h-9 w-9'}`;
    return <div>
        <div className={`${compact ? 'mt-3' : 'mt-4'} flex gap-2`} role="group" aria-label="Choose your phone">
            {(['ios', 'android'] as const).map(phone => <button key={phone} type="button" aria-pressed={platform === phone} onClick={() => setPlatform(phone)} className={`min-h-11 flex-1 rounded-xl px-3 text-xs font-extrabold ${platform === phone ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>
                {phone === 'ios' ? 'iPhone / iPad' : 'Android'}
            </button>)}
        </div>
        <figure className={`${compact ? 'mt-3' : 'mt-4'} rounded-2xl bg-muted/60 p-3`} aria-label="Installation preview">
            <div className="flex items-center justify-between gap-2" aria-hidden="true">
                <div className="flex items-center gap-2 rounded-xl bg-card px-3 py-2 text-xs font-bold">
                    {platform === 'ios' ? <Share className="h-5 w-5 text-primary" /> : <MoreVertical className="h-5 w-5 text-primary" />}
                    {platform === 'ios' ? 'Share' : 'Menu'}
                </div>
                <span className="text-primary">→</span>
                <div className="flex flex-col items-center gap-1"><Logo compact size="h-9" /><span className="text-[10px] font-bold">Home screen</span></div>
            </div>
            <figcaption className="mt-2 text-center text-xs leading-5 text-muted-foreground">{compact ? 'Your cinema club, one tap away.' : 'A Filmee icon on your phone. Your cinema club, one tap away.'}</figcaption>
        </figure>
        {platform === 'ios' ? (
            <ol aria-label="iPhone and iPad steps" className={listClass}>
                <li className={itemClass}>
                    <span className={iconClass}><Compass className="h-5 w-5" aria-hidden="true" /></span>
                    <span>1. Open Filmee in <strong>Safari</strong>.</span>
                </li>
                <li className={itemClass}>
                    <span className={iconClass}><Share className="h-5 w-5" aria-hidden="true" /></span>
                    <span>2. Tap <strong>Share</strong> — the square with an up arrow. If hidden, open Safari’s menu first.</span>
                </li>
                <li className={itemClass}>
                    <span className={iconClass}><Smartphone className="h-5 w-5" aria-hidden="true" /></span>
                    <span>3. Tap <strong>Add to Home Screen</strong>.</span>
                </li>
                <li className={itemClass}>
                    <span className={iconClass}><ToggleRight className="h-5 w-5" aria-hidden="true" /></span>
                    <span>4. If you see <strong>Open as Web App</strong>, keep it on. Tap <strong>Add</strong>.</span>
                </li>
            </ol>
        ) : (
            <ol aria-label="Android steps" className={listClass}>
                <li className={itemClass}>
                    <span className={iconClass}><Compass className="h-5 w-5" aria-hidden="true" /></span>
                    <span>1. Open Filmee in <strong>Chrome, Samsung Internet or Microsoft Edge</strong>.</span>
                </li>
                <li className={itemClass}>
                    <span className={iconClass}><MoreVertical className="h-5 w-5" aria-hidden="true" /></span>
                    <span>2. Open your <strong>browser’s menu</strong>. Chrome: three dots at the top right. Samsung Internet: ☰ at the bottom right.</span>
                </li>
                <li className={itemClass}>
                    <span className={iconClass}><Smartphone className="h-5 w-5" aria-hidden="true" /></span>
                    <span>3. Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. Samsung Internet: <strong>Add page to</strong> → <strong>Home screen</strong>.</span>
                </li>
                <li className={itemClass}>
                    <span className={iconClass}><Download className="h-5 w-5" aria-hidden="true" /></span>
                    <span>4. Tap <strong>Install</strong> or <strong>Add</strong> to finish.</span>
                </li>
            </ol>
        )}
        {platform === 'ios' && (
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
                If an old Filmee icon opens in your browser, remove it and follow these steps again.
            </p>
        )}
    </div>;
}
