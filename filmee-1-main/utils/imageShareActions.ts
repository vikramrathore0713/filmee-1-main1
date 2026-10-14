/** Same Blob download and iOS save behavior used by Filmee review shares. */
export function saveBlob(blob: Blob, fileName: string) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
}

export function isAppleMobileDevice() {
    const navigatorWithPlatform = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = navigatorWithPlatform.userAgentData?.platform || navigator.platform || '';
    return /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(platform) && navigator.maxTouchPoints > 1);
}

export function canShareImage(file: File) {
    try {
        return typeof navigator.share === 'function'
            && (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }));
    } catch { return false; }
}

/** The file is prepared before the tap, preserving iOS transient activation. */
export async function sharePreparedImage(file: File, options: { save: boolean; title: string; text: string; url: string }) {
    if (!canShareImage(file) || (options.save && !isAppleMobileDevice())) {
        saveBlob(file, file.name);
        return 'downloaded' as const;
    }
    const fileOnly = { files: [file], title: options.title };
    const combined = { ...fileOnly, text: options.text, url: options.url };
    let payload = options.save ? fileOnly : combined;
    // Some browsers support files but reject mixed image/link payloads.
    if (!options.save && typeof navigator.canShare === 'function' && !navigator.canShare(combined)) payload = fileOnly;
    try {
        await navigator.share(payload);
    } catch (error) {
        const name = (error as Error)?.name;
        // Older Safari can expose share() without supporting files/canShare().
        // A requested save must still work when its native sheet is unavailable.
        if (name !== 'AbortError' && (options.save || name === 'TypeError' || name === 'NotSupportedError')) {
            saveBlob(file, file.name);
            return 'downloaded' as const;
        }
        throw error;
    }
    // Resolution means the share sheet accepted it, not that a destination kept the URL.
    return options.save ? 'save-sheet' as const : 'share-sheet' as const;
}
