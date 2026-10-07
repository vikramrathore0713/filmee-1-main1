import React, { useRef, useState, useEffect } from 'react';
import { X, Play, Pause, Volume2, VolumeX } from 'lucide-react';
import { Modal, ModalContent } from './ui';

interface VideoModalProps {
    isOpen: boolean;
    onClose: () => void;
    videoUrl: string;
    startTime?: number;
    endTime?: number;
    initialTime?: number;
}

export function VideoModal({ isOpen, onClose, videoUrl, startTime, endTime, initialTime = 0 }: VideoModalProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [videoNode, setVideoNode] = useState<HTMLVideoElement | null>(null);
    const captureVideo = React.useCallback((node: HTMLVideoElement | null) => {
        videoRef.current = node;
        setVideoNode(node);
    }, []);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(false); // Default unmuted in fullscreen
    const [progress, setProgress] = useState(0);

    useEffect(() => {
        const video = videoNode;
        if (!video) return;

        if (isOpen) {
            video.currentTime = initialTime;
            void video.play().catch(() => setIsPlaying(false));
        } else {
            video.pause();
        }
    }, [isOpen, initialTime, videoNode]);

    const togglePlay = (e: React.SyntheticEvent) => {
        e.stopPropagation();
        const video = videoRef.current;
        if (!video) return;

        if (video.paused) {
            void video.play().catch(() => setIsPlaying(false));
        } else {
            video.pause();
        }
    };

    const toggleMute = (e: React.SyntheticEvent) => {
        e.stopPropagation();
        const video = videoRef.current;
        if (!video) return;

        video.muted = !video.muted;
        setIsMuted(video.muted);
    };

    const handleTimeUpdate = () => {
        if (videoRef.current) {
            const current = videoRef.current.currentTime;
            const duration = videoRef.current.duration;

            // Handle trimming
            if (endTime && current >= endTime) {
                videoRef.current.currentTime = startTime || 0;
                void videoRef.current.play().catch(() => setIsPlaying(false));
            }

            setProgress(Number.isFinite(duration) && duration > 0 ? (current / duration) * 100 : 0);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} className="w-full h-full m-0 p-0 max-w-none" fullScreen ariaLabel="Video player">
            <ModalContent className="w-full h-full max-w-none max-h-none rounded-none border-0 bg-black flex flex-col justify-center relative">
                <button
                    type="button"
                    aria-label="Close video"
                    onClick={onClose}
                    className="absolute left-6 top-8 z-50 rounded-full bg-black/50 p-3 text-white backdrop-blur-md transition-colors hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                    <X className="h-6 w-6" aria-hidden="true" />
                </button>

                <div className="group relative flex flex-1 items-center justify-center">
                    <video
                        ref={captureVideo}
                        src={videoUrl}
                        className="max-w-full max-h-full w-auto h-auto object-contain"
                        muted={isMuted}
                        playsInline
                        onTimeUpdate={handleTimeUpdate}
                        onPlay={() => setIsPlaying(true)}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => setIsPlaying(false)}
                        onVolumeChange={(event) => setIsMuted(event.currentTarget.muted)}
                        aria-label="Fullscreen video"
                        loop={!endTime}
                    />

                    {/* The full-frame button supports pointer, Enter, and Space play/pause. */}
                    <button
                        type="button"
                        aria-label={isPlaying ? 'Pause video' : 'Play video'}
                        className={`absolute inset-0 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white ${isPlaying ? 'bg-transparent' : 'bg-black/20'}`}
                        onClick={togglePlay}
                    >
                        {!isPlaying && (
                            <span className="rounded-full bg-white/20 p-4 backdrop-blur-md">
                                <Play className="w-12 h-12 text-white fill-current" aria-hidden="true" />
                            </span>
                        )}
                    </button>
                </div>

                {/* Bottom Controls */}
                <div className="absolute bottom-0 left-0 right-0 p-6 pb-10 bg-gradient-to-t from-black/90 via-black/60 to-transparent z-50">
                    <div className="flex items-center justify-between mb-4">
                        <button
                            type="button"
                            aria-label={isPlaying ? 'Pause video' : 'Play video'}
                            onClick={togglePlay}
                            className="p-2 text-white hover:text-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                            {isPlaying ? <Pause className="w-8 h-8 fill-current" aria-hidden="true" /> : <Play className="w-8 h-8 fill-current" aria-hidden="true" />}
                        </button>

                        <button
                            type="button"
                            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                            onClick={toggleMute}
                            className="p-2 text-white hover:text-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                            {isMuted ? <VolumeX className="w-8 h-8" aria-hidden="true" /> : <Volume2 className="w-8 h-8" aria-hidden="true" />}
                        </button>
                    </div>

                    {/* Progress Bar */}
                    <div
                        className="h-1.5 w-full overflow-hidden rounded-full bg-gray-700"
                        role="progressbar"
                        aria-label="Video progress"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(progress)}
                    >
                        <div
                            className="h-full bg-white transition-all duration-100 ease-linear"
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                </div>
            </ModalContent>
        </Modal>
    );
}
