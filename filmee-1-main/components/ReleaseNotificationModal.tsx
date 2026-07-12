import React from 'react';
import { X, Calendar, Play } from 'lucide-react';
import { Button, Modal, ModalContent } from './ui';
import { Movie } from '../types';
import { useNavigate } from 'react-router-dom';

interface ReleaseNotificationModalProps {
    movie: Movie;
    onClose: () => void;
}

export const ReleaseNotificationModal: React.FC<ReleaseNotificationModalProps> = ({ movie, onClose }) => {
    const navigate = useNavigate();

    const handleViewDetails = () => {
        onClose();
        navigate(`/movie/${movie.id}`);
    };

    return (
        <Modal isOpen onClose={onClose} className="max-w-md" ariaLabel={`${movie.title} released today`}>
            <ModalContent className="relative w-full border-border bg-card text-card-foreground">

                {/* Close Button */}
                <button
                    type="button"
                    onClick={onClose}
                    className="absolute top-3 right-3 z-10 p-2 bg-black/20 hover:bg-black/40 text-white rounded-full transition-colors backdrop-blur-md"
                    aria-label="Close release notification"
                >
                    <X className="w-5 h-5" />
                </button>

                {/* Image Section */}
                <div className="relative h-64 w-full">
                    <img
                        src={movie.backdrop || movie.poster}
                        alt={movie.title}
                        className="w-full h-full object-cover object-top"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                    <div className="absolute bottom-4 left-4 right-4 text-white">
                        <div className="inline-flex items-center gap-2 bg-blue-600 px-3 py-1 rounded-full text-xs font-bold mb-2 shadow-lg">
                            <Calendar className="w-3 h-3" />
                            Released Today!
                        </div>
                        <h2 className="text-2xl font-bold leading-tight shadow-black drop-shadow-md">{movie.title}</h2>
                    </div>
                </div>

                {/* Content Section */}
                <div className="p-6 space-y-4">
                    <p className="text-muted-foreground">
                        <span className="font-semibold text-foreground">Good news!</span> A movie from your watchlist has just been released. Be the first to watch it!
                    </p>

                    <div className="flex gap-3 pt-2">
                        <Button
                            onClick={handleViewDetails}
                            className="flex-1 gap-2"
                        >
                            <Play className="w-4 h-4 fill-current" />
                            View Details
                        </Button>
                        <Button
                            onClick={onClose}
                            variant="outline"
                            className="flex-1"
                        >
                            Close
                        </Button>
                    </div>
                </div>
            </ModalContent>
        </Modal>
    );
};
