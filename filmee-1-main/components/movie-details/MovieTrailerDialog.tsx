import { X } from 'lucide-react';

import { Modal, ModalContent } from '../ui';

export interface MovieTrailerDialogProps {
    open: boolean;
    videoKey: string | null;
    title: string;
    onOpenChange: (open: boolean) => void;
}

export function MovieTrailerDialog({
    open,
    videoKey,
    title,
    onOpenChange,
}: MovieTrailerDialogProps) {
    const closeDialog = () => onOpenChange(false);
    const trailerTitle = `${title} trailer`;

    return (
        <Modal
            isOpen={open}
            onClose={closeDialog}
            ariaLabel={trailerTitle}
            className="h-full w-full max-w-none"
            backdropClassName="bg-black/90 backdrop-blur-xl"
            fullScreen
        >
            <ModalContent className="relative h-full w-full max-w-none rounded-none border-0 bg-black text-white">
                <header className="relative z-10 flex min-h-16 shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-black/80 pb-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl">
                    <p className="min-w-0 truncate text-sm font-bold sm:text-base">
                        {trailerTitle}
                    </p>
                    <button
                        type="button"
                        onClick={closeDialog}
                        aria-label="Close trailer"
                        className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                    >
                        <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                </header>

                <div className="flex min-h-0 flex-1 items-center justify-center pb-[max(0rem,env(safe-area-inset-bottom))] pl-[max(0rem,env(safe-area-inset-left))] pr-[max(0rem,env(safe-area-inset-right))] sm:px-6 sm:pb-6">
                    {videoKey ? (
                        <div className="aspect-video w-full max-w-6xl overflow-hidden bg-black shadow-2xl sm:rounded-2xl sm:border sm:border-white/10">
                            <iframe
                                key={videoKey}
                                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoKey)}?autoplay=1&rel=0&playsinline=1`}
                                title={trailerTitle}
                                className="h-full w-full border-0"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                referrerPolicy="strict-origin-when-cross-origin"
                                allowFullScreen
                            />
                        </div>
                    ) : (
                        <p className="px-6 text-center text-sm font-medium text-white/65">
                            This trailer is unavailable right now.
                        </p>
                    )}
                </div>
            </ModalContent>
        </Modal>
    );
}
