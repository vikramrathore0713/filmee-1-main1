import React, { useState, useRef, useEffect } from 'react';
import { motion, useMotionValue } from 'framer-motion';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { getUserFacingError } from '../utils/userFacingError';

interface ImageCropperModalProps {
    isOpen: boolean;
    onClose: () => void;
    imageSrc: string;
    onCropComplete: (croppedBlob: Blob) => Promise<void>;
}

export function ImageCropperModal({ isOpen, onClose, imageSrc, onCropComplete }: ImageCropperModalProps) {
    const [zoom, setZoom] = useState(1);
    const [isProcessing, setIsProcessing] = useState(false);
    const [aspect, setAspect] = useState<number | null>(null);
    const [error, setError] = useState('');
    const imageRef = useRef<HTMLImageElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    // Track drag position
    const x = useMotionValue(0);
    const y = useMotionValue(0);
    const handleRequestClose = () => {
        if (!isProcessing) onClose();
    };

    // Load image to get aspect ratio reliably
    useEffect(() => {
        if (isOpen && imageSrc) {
            setZoom(1);
            x.set(0);
            y.set(0);
            setAspect(null);
            setError('');
            console.log('[ImageCropper] Modal opened, loading image...');

            const img = new Image();
            img.onload = () => {
                const r = img.naturalWidth / img.naturalHeight;
                console.log('[ImageCropper] Image loaded via new Image()', { w: img.naturalWidth, h: img.naturalHeight, r });
                setAspect(r);
            };
            img.onerror = (e) => {
                console.error('[ImageCropper] Failed to load image', e);
                setError('We could not load this image. Choose another photo and try again.');
            };
            img.src = imageSrc;
        }
    }, [isOpen, imageSrc, x, y]);

    const handleSave = async () => {
        console.log('[ImageCropper] handleSave called');
        if (!imageRef.current || !containerRef.current || aspect === null) {
            console.error('[ImageCropper] Crop preview is not ready');
            setError('The crop preview is not ready yet. Please wait and try again.');
            return;
        }

        setError('');
        setIsProcessing(true);

        try {
            console.log('[ImageCropper] Starting canvas processing');
            const canvas = document.createElement('canvas');
            const size = 400; // Output size
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');

            if (!ctx) throw new Error('No context');

            const img = imageRef.current;
            const container = containerRef.current;

            // Viewport size
            const viewportSize = container.clientWidth;
            const ratio = size / viewportSize;
            console.log('[ImageCropper] Dimensions:', { viewportSize, ratio, aspect, zoom });

            // Calculate rendered dimensions based on current zoom
            let renderWidth, renderHeight;
            if (aspect > 1) {
                // Landscape: Height fits container, Width scales
                renderHeight = viewportSize * zoom;
                renderWidth = renderHeight * aspect;
            } else {
                // Portrait: Width fits container, Height scales
                renderWidth = viewportSize * zoom;
                renderHeight = renderWidth / aspect;
            }

            // Calculate position
            const currentX = x.get();
            const currentY = y.get();

            const left = (viewportSize - renderWidth) / 2 + currentX;
            const top = (viewportSize - renderHeight) / 2 + currentY;

            console.log('[ImageCropper] Draw params:', { left, top, renderWidth, renderHeight, currentX, currentY });

            // Clear canvas
            ctx.clearRect(0, 0, size, size);

            // Draw
            ctx.drawImage(
                img,
                left * ratio,
                top * ratio,
                renderWidth * ratio,
                renderHeight * ratio
            );

            canvas.toBlob(async (blob) => {
                if (blob) {
                    console.log('[ImageCropper] Blob created, calling onCropComplete');
                    try {
                        await onCropComplete(blob);
                        console.log('[ImageCropper] Upload complete');
                        setIsProcessing(false);
                        // Modal will be closed by parent on success, or we can close it here if parent doesn't
                        // But parent logic in Profile.tsx calls setIsCropperOpen(false)
                    } catch (error) {
                        console.error('[ImageCropper] Upload failed', error);
                        setError(getUserFacingError(error, 'We could not save your profile photo. Please try again.'));
                        setIsProcessing(false);
                    }
                } else {
                    console.error('[ImageCropper] Failed to create blob');
                    setError('We could not prepare this image. Please try another photo.');
                    setIsProcessing(false);
                }
            }, 'image/jpeg', 0.9);

        } catch (e) {
            console.error('[ImageCropper] Error in handleSave:', e);
            setError(getUserFacingError(e, 'We could not prepare this image. Please try again.'));
            setIsProcessing(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={handleRequestClose} closeDisabled={isProcessing} ariaLabel="Edit profile picture" className="max-w-md">
            <ModalContent className="bg-card border border-border rounded-2xl overflow-hidden flex flex-col">
                <div className="p-4 border-b border-border flex items-center justify-between">
                    <h3 className="font-bold text-lg">Edit Profile Picture</h3>
                    <button type="button" onClick={handleRequestClose} disabled={isProcessing} aria-label="Close image editor" className="p-2 hover:bg-muted rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50">
                        <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                </div>

                <div className="min-h-0 overflow-y-auto p-6 flex flex-col items-center gap-6">
                    <p id="crop-instructions" className="text-center text-sm text-muted-foreground">
                        Drag the photo to reposition it, then use the zoom control to adjust the crop.
                    </p>
                    {/* Crop Area - Added flex centering */}
                    <div
                        className="relative w-64 h-64 rounded-full overflow-hidden ring-4 ring-primary/20 bg-black/50 cursor-move flex items-center justify-center"
                        ref={containerRef}
                        role="group"
                        aria-label="Profile photo crop preview"
                        aria-describedby="crop-instructions"
                    >
                        {/* Grid/Overlay */}
                        <div className="absolute inset-0 z-10 pointer-events-none border-2 border-white/20 rounded-full" />

                        <motion.img
                            ref={imageRef}
                            src={imageSrc}
                            alt="Crop preview"
                            className="max-w-none"
                            style={{
                                x,
                                y,
                                width: aspect && aspect > 1 ? 'auto' : `${zoom * 100}%`,
                                height: aspect && aspect > 1 ? `${zoom * 100}%` : 'auto',
                            }}
                            drag
                            dragConstraints={containerRef}
                            dragElastic={0.05}
                            draggable={false}
                        />
                    </div>

                    {/* Controls */}
                    <div className="w-full space-y-4">
                        <div className="flex items-center gap-3">
                            <ZoomOut className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                            <label htmlFor="profile-photo-zoom" className="sr-only">Profile photo zoom</label>
                            <input
                                id="profile-photo-zoom"
                                type="range"
                                min={1}
                                max={3}
                                step={0.1}
                                value={zoom}
                                onChange={(e) => setZoom(parseFloat(e.target.value))}
                                aria-valuetext={`${zoom.toFixed(1)} times zoom`}
                                aria-describedby="crop-instructions"
                                className="flex-1 h-2 bg-muted rounded-lg appearance-none cursor-pointer accent-primary"
                            />
                            <ZoomIn className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                        </div>

                        {error && (
                            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                                {error}
                            </p>
                        )}

                        <div role="status" aria-live="polite" className="sr-only">
                            {isProcessing ? 'Saving profile photo.' : aspect === null && !error ? 'Loading crop preview.' : ''}
                        </div>

                        <div className="flex justify-end gap-3">
                            <Button type="button" variant="ghost" onClick={handleRequestClose} disabled={isProcessing}>Cancel</Button>
                            <Button type="button" onClick={handleSave} disabled={isProcessing || aspect === null} aria-busy={isProcessing} className="bg-primary text-primary-foreground hover:bg-primary/90">
                                {isProcessing ? 'Saving...' : 'Save Photo'}
                            </Button>
                        </div>
                    </div>
                </div>
            </ModalContent>
        </Modal>
    );
}
