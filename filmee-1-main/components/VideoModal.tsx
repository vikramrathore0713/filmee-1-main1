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
    const [isPlaying, setIsPlaying] = useState(true); // Auto-play when opened
    const [isMuted, setIsMuted] = useState(false); // Default unmuted in fullscreen
    const [progress, setProgress] = useState(0);

    useEffect(() => {
        if (isOpen && videoRef.current) {
            videoRef.current.currentTime = initialTime;
            videoRef.current.play().catch(e => console.log("Autoplay failed", e));
        }
    }, [isOpen, initialTime]);

    const togglePlay = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause();
            } else {
                videoRef.current.play();
            }
            setIsPlaying(!isPlaying);
        }
    };

    const toggleMute = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (videoRef.current) {
            videoRef.current.muted = !isMuted;
            setIsMuted(!isMuted);
        }
    };

    const handleTimeUpdate = () => {
        if (videoRef.current) {
            const current = videoRef.current.currentTime;
            const duration = videoRef.current.duration;

            // Handle trimming
            if (endTime && current >= endTime) {
                videoRef.current.currentTime = startTime || 0;
                videoRef.current.play();
            }

            setProgress((current / duration) * 100);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} className="w-full h-full m-0 p-0 max-w-none" fullScreen>
            <ModalContent className="w-full h-full max-w-none max-h-none rounded-none border-0 bg-black flex flex-col justify-center relative">
                <button
                    onClick={onClose}
                    className="absolute top-8 left-6 z-50 p-3 rounded-full bg-black/50 text-white backdrop-blur-md hover:bg-black/70 transition-colors"
                >
                    <X className="w-6 h-6" />
                </button>

                <div className="flex-1 flex items-center justify-center relative group" onClick={togglePlay}>
                    <video
                        ref={videoRef}
                        src={videoUrl}
                        className="max-w-full max-h-full w-auto h-auto object-contain"
                        muted={isMuted}
                        playsInline
                        onTimeUpdate={handleTimeUpdate}
                        onEnded={() => setIsPlaying(false)}
                        loop={!endTime}
                    />

                    {/* Play/Pause Overlay */}
                    {!isPlaying && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                            <div className="p-4 bg-white/20 backdrop-blur-md rounded-full">
                                <Play className="w-12 h-12 text-white fill-current" />
                            </div>
                        </div>
                    )}
                </div>

                {/* Bottom Controls */}
                <div className="absolute bottom-0 left-0 right-0 p-6 pb-10 bg-gradient-to-t from-black/90 via-black/60 to-transparent z-50">
                    <div className="flex items-center justify-between mb-4">
                        <button onClick={togglePlay} className="text-white hover:text-gray-300 p-2">
                            {isPlaying ? <Pause className="w-8 h-8 fill-current" /> : <Play className="w-8 h-8 fill-current" />}
                        </button>

                        <button onClick={toggleMute} className="text-white hover:text-gray-300 p-2">
                            {isMuted ? <VolumeX className="w-8 h-8" /> : <Volume2 className="w-8 h-8" />}
                        </button>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full h-1.5 bg-gray-700 rounded-full overflow-hidden">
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
