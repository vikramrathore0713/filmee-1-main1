import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Instagram, Loader2, Send, X } from 'lucide-react';
import { Button, Modal, ModalContent } from '../ui';
import {
    createPredictionShareImage, PREDICTION_SHARE_FORMATS, predictionShareFileName,
    predictionShareText, predictionShareUrl, type PredictionShareFormat, type PredictionShareSnapshot,
} from '../../utils/predictionShareCard';
import { canShareImage, isAppleMobileDevice, saveBlob, sharePreparedImage } from '../../utils/imageShareActions';
import '../../src/styles/review-share.css';

export default function PredictionShareSheet({ snapshot, onClose }: { snapshot: PredictionShareSnapshot; onClose: () => void }) {
    const [format, setFormat] = useState<PredictionShareFormat>('portrait');
    const [prepared, setPrepared] = useState<{ source: PredictionShareSnapshot; format: PredictionShareFormat; file: File; url: string } | null>(null);
    const [error, setError] = useState(''), [notice, setNotice] = useState(''), [working, setWorking] = useState(false), [retry, setRetry] = useState(0);
    const actionLock = useRef(false), generation = useRef(0);
    const current = prepared?.source === snapshot && prepared.format === format ? prepared : null;
    const link = predictionShareUrl(snapshot.prediction.movieId);
    useEffect(() => {
        ++generation.current;
        let active = true, url = '';
        setPrepared(null); setError(''); setNotice(''); setWorking(false);
        void createPredictionShareImage(snapshot, format).then(blob => {
            if (!active) return;
            const file = new File([blob], predictionShareFileName(snapshot.prediction, format), { type: 'image/png' });
            url = URL.createObjectURL(file);
            setPrepared({ source: snapshot, format, file, url });
        }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'The prediction image could not be created. Try again.'); });
        return () => { active = false; ++generation.current; if (url) URL.revokeObjectURL(url); };
    }, [snapshot, format, retry]);

    const imageAction = async (action: 'share' | 'save' | 'instagram') => {
        if (!current || actionLock.current) return;
        actionLock.current = true;
        const version = generation.current;
        setWorking(true); setError(''); setNotice('');
        try {
            // The PNG is ready before the tap; do not await rendering or clipboard
            // work here and lose Safari's transient native-share activation.
            const result = await sharePreparedImage(current.file, {
                save: action === 'save', title: `My prediction · ${snapshot.prediction.movie.title}`,
                text: predictionShareText(snapshot), url: link,
            });
            if (generation.current === version) setNotice(result === 'downloaded'
                ? 'PNG downloaded. Attach it on X or Instagram and copy the prediction link.'
                : result === 'save-sheet' ? 'Choose Save Image in the share sheet to keep it in Photos.'
                : action === 'instagram' ? 'Choose Instagram if available. Use Copy link for a story link sticker or your caption.'
                : 'Image sent to the share sheet. Copy the link separately if your chosen app needs it.');
        } catch (e) {
            if (generation.current === version && (e as Error)?.name !== 'AbortError') setError('Sharing could not open. Use Download PNG and Copy link to share your prediction.');
        } finally { actionLock.current = false; if (generation.current === version) setWorking(false); }
    };
    const shareX = () => {
        if (!current || actionLock.current) return;
        // Web intents cannot attach local files. Open the composer and provide
        // the real PNG separately; never claim that X uploaded the image.
        const query = new URLSearchParams({ text: predictionShareText(snapshot), url: link });
        window.open(`https://twitter.com/intent/tweet?${query}`, '_blank', 'noopener,noreferrer');
        saveBlob(current.file, current.file.name);
        setNotice('X composer opened with your prediction link. Attach the downloaded PNG to your post.');
    };
    const copy = async () => {
        const version = generation.current;
        try {
            await navigator.clipboard.writeText(link);
            if (generation.current === version) setNotice('Prediction link copied.');
        } catch { if (generation.current === version) setNotice('Select the prediction address below to copy it.'); }
    };
    const size = PREDICTION_SHARE_FORMATS[format];
    return <Modal isOpen onClose={onClose} ariaLabel="Share my prediction" className="review-share-dialog w-full max-w-xl">
        <ModalContent className="review-share-sheet flex w-full flex-col overflow-hidden rounded-[1.75rem] border border-border/70 bg-card shadow-[0_24px_80px_rgba(0,0,0,0.3)]">
            <header className="flex shrink-0 items-center justify-between border-b border-border/65 px-4 pb-3 pt-4 sm:px-5">
                <div><span className="section-eyebrow">FILMEE studio</span><h2 className="mt-1.5 text-lg font-extrabold tracking-[-0.03em] text-foreground">Share my prediction</h2></div>
                <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close prediction share" className="h-11 w-11 rounded-full border-transparent bg-transparent shadow-none"><X className="h-5 w-5" aria-hidden="true" /></Button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5" data-modal-scroll>
                <div className={`review-share-preview relative mx-auto w-full overflow-hidden rounded-[1.35rem] border border-border bg-background ${format === 'landscape' ? 'aspect-video max-w-[30rem]' : format === 'portrait' ? 'aspect-[3/4] max-w-[19rem]' : 'aspect-[9/16] max-w-[15rem]'}`} role="region" aria-label="Prediction share image preview">
                    {current ? <img src={current.url} alt={`My prediction for ${snapshot.prediction.movie.title} by @${snapshot.username.replace(/^@+/, '')}`} className="h-full w-full object-contain" />
                        : <div className="flex h-full items-center justify-center text-muted-foreground">{error ? <Button variant="outline" onClick={() => setRetry(n => n + 1)}>Retry image</Button> : <Loader2 className="h-6 w-6 animate-spin motion-reduce:animate-none" aria-label="Preparing prediction image" />}</div>}
                </div>
                <div className="mt-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Prediction image format">
                    {(Object.keys(PREDICTION_SHARE_FORMATS) as PredictionShareFormat[]).map(value => <Button key={value} size="sm" variant={format === value ? 'default' : 'outline'} disabled={working} aria-pressed={format === value} onClick={() => setFormat(value)} className="min-h-11 rounded-xl">{PREDICTION_SHARE_FORMATS[value].label} · {PREDICTION_SHARE_FORMATS[value].detail}</Button>)}
                </div>
                <p className="mt-2 text-center text-xs text-muted-foreground">{size.width} × {size.height} PNG · Your saved prediction</p>
                {notice && <p role="status" className="mt-2 text-center text-xs text-foreground">{notice}</p>}
                {error && <p role="alert" className="mt-2 text-center text-xs text-destructive">{error}</p>}
            </div>
            <footer className="shrink-0 border-t border-border/65 bg-card px-4 pb-3 pt-3 sm:px-5 sm:pb-4">
                <div className="grid grid-cols-2 gap-2">
                    <Button onClick={() => void imageAction('share')} disabled={!current || working} className="min-h-12 gap-2 rounded-xl">{working ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}{current ? 'Share image' : 'Preparing image'}</Button>
                    <Button variant="outline" onClick={() => void imageAction('save')} disabled={!current || working} className="min-h-12 gap-2 rounded-xl"><Download className="h-4 w-4" aria-hidden="true" />Download PNG</Button>
                    <Button variant="outline" onClick={shareX} disabled={!current || working} className="min-h-11 gap-2 rounded-xl">Share to X</Button>
                    <Button variant="outline" onClick={() => void imageAction('instagram')} disabled={!current || working} className="min-h-11 gap-2 rounded-xl"><Instagram className="h-4 w-4" aria-hidden="true" />Instagram</Button>
                </div>
                <button type="button" onClick={() => void copy()} className="pressable mt-1 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-extrabold text-muted-foreground hover:bg-muted/55 hover:text-foreground">{notice === 'Prediction link copied.' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}Copy link</button>
                <p className="break-all select-all text-center text-[10px] text-muted-foreground">{link}</p>
                <p className="mt-1 text-center text-[11px] leading-4 text-muted-foreground">{current && !canShareImage(current.file) ? 'Attach the PNG in X or Instagram.' : 'Choose an app in your phone’s share sheet.'} Some apps need the link copied separately.{isAppleMobileDevice() ? ' Choose Save Image to save to Photos.' : ''}</p>
            </footer>
        </ModalContent>
    </Modal>;
}
