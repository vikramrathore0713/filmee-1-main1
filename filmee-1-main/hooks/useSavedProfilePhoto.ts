import { useEffect, useState } from 'react';

type SavedPhoto = { ownerId: string; remoteUrl: string; blob: Blob };

/** Display the acknowledged crop while its newly hosted image is loading. */
export function useSavedProfilePhoto(ownerId?: string, remoteUrl?: string) {
    const [saved, setSaved] = useState<SavedPhoto | null>(null);
    const [preview, setPreview] = useState<{ saved: SavedPhoto; url: string } | null>(null);
    useEffect(() => {
        if (!saved || saved.ownerId !== ownerId || saved.remoteUrl !== remoteUrl) {
            setPreview(null);
            if (saved) setSaved(null);
            return;
        }
        // Create in the effect so StrictMode cleanup never leaves a revoked
        // object URL in use. No temporary URL is persisted in the user profile.
        const url = URL.createObjectURL(saved.blob);
        let active = true;
        setPreview({ saved, url });
        const image = new Image();
        image.onload = () => { if (active) setSaved(current => current === saved ? null : current); };
        image.src = saved.remoteUrl;
        return () => {
            active = false;
            image.onload = null;
            URL.revokeObjectURL(url);
        };
    }, [saved, ownerId, remoteUrl]);
    return {
        avatarSrc: preview && preview.saved === saved && saved.ownerId === ownerId && saved.remoteUrl === remoteUrl
            ? preview.url : remoteUrl,
        showSavedPhoto: (ownerId: string, remoteUrl: string, blob: Blob) => setSaved({ ownerId, remoteUrl, blob }),
    };
}
