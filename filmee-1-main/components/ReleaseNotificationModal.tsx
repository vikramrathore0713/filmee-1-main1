import React from 'react';
import { X, Calendar, Play } from 'lucide-react';
import { Button } from './ui';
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden relative animate-in zoom-in-95 duration-200">

                {/* Close Button */}
                <button
                    onClick={onClose}
                    className="absolute top-3 right-3 z-10 p-2 bg-black/20 hover:bg-black/40 text-white rounded-full transition-colors backdrop-blur-md"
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
                    <p className="text-slate-600">
                        <span className="font-semibold text-slate-900">Good news!</span> A movie from your watchlist has just been released. Be the first to watch it!
                    </p>

                    <div className="flex gap-3 pt-2">
                        <Button
                            onClick={handleViewDetails}
                            className="flex-1 gap-2 !bg-slate-900 hover:!bg-slate-800 !text-white shadow-lg shadow-slate-900/20"
                        >
                            <Play className="w-4 h-4 fill-current" />
                            View Details
                        </Button>
                        <Button
                            onClick={onClose}
                            variant="default"
                            className="flex-1 border border-slate-200 !bg-white hover:!bg-slate-50 !text-slate-700"
                        >
                            Close
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
};
