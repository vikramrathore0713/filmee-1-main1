import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, X, Loader2, Shield, KeyRound } from 'lucide-react';
import { Button } from './ui';
import { mockDb, TMDB_IMAGE_BASE } from '../mockDb';
import { getUserFacingError } from '../utils/userFacingError';

interface PredictionVaultProps {
    isOpen: boolean;
    onClose: () => void;
    movie: {
        id: string;
        title: string;
        poster?: string;
        release_date?: string;
        media_type?: 'movie' | 'tv';
    };
    onSuccess?: () => void;
}

export function PredictionVault({ isOpen, onClose, movie, onSuccess }: PredictionVaultProps) {
    const [predictionText, setPredictionText] = useState('');
    const [isLocking, setIsLocking] = useState(false);
    const [isLocked, setIsLocked] = useState(false);
    const [error, setError] = useState('');

    const handleLockPrediction = async () => {
        if (!predictionText.trim()) {
            setError('Please enter your prediction');
            return;
        }

        if (predictionText.trim().length < 10) {
            setError('Prediction must be at least 10 characters');
            return;
        }

        setError('');
        setIsLocking(true);

        try {
            await mockDb.createPrediction(
                movie.id,
                movie.title,
                predictionText.trim(),
                movie.poster,
                movie.media_type || 'movie'
            );

            // Show locked state for dramatic effect
            setIsLocked(true);

            // Wait for animation then close
            setTimeout(() => {
                onSuccess?.();
                handleClose();
            }, 2000);
        } catch (err: any) {
            console.error('Failed to lock prediction:', err);
            setError(getUserFacingError(err, 'We could not lock that prediction. Please try again.'));
            setIsLocking(false);
        }
    };

    const handleClose = () => {
        setPredictionText('');
        setIsLocking(false);
        setIsLocked(false);
        setError('');
        onClose();
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4"
                    onClick={handleClose}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.9, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.9, y: 20 }}
                        transition={{ type: "spring", damping: 25, stiffness: 300 }}
                        className="relative w-full max-w-lg overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Vault Container */}
                        <div className="relative">
                            {/* Outer glow effect */}
                            <div className="absolute -inset-1 bg-gradient-to-br from-amber-500/30 via-orange-600/20 to-red-500/30 rounded-3xl blur-xl" />

                            {/* Main vault card */}
                            <div className="relative bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-2xl border-2 border-amber-500/30 overflow-hidden shadow-2xl">

                                {/* Vault header with metallic effect */}
                                <div className="relative bg-gradient-to-r from-amber-900/40 via-amber-800/30 to-amber-900/40 p-6 border-b border-amber-500/20">
                                    {/* Close button */}
                                    <button
                                        onClick={handleClose}
                                        disabled={isLocking}
                                        className="absolute top-4 right-4 p-2 rounded-full bg-slate-800/50 hover:bg-slate-700/50 text-slate-400 hover:text-white transition-colors disabled:opacity-50"
                                    >
                                        <X className="w-5 h-5" />
                                    </button>

                                    {/* Vault icon */}
                                    <div className="flex items-center gap-4">
                                        <div className="relative">
                                            <div className="absolute -inset-2 bg-amber-500/20 rounded-full blur-lg" />
                                            <div className="relative w-14 h-14 rounded-xl bg-gradient-to-br from-amber-600 to-orange-700 flex items-center justify-center shadow-lg shadow-amber-500/20">
                                                <Shield className="w-7 h-7 text-amber-100" />
                                            </div>
                                        </div>
                                        <div>
                                            <h2 className="text-xl font-bold text-amber-100">Prediction Vault</h2>
                                            <p className="text-amber-200/60 text-sm">Lock in your theory forever</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Movie info */}
                                <div className="p-6 pb-4">
                                    <div className="flex items-center gap-4 mb-6">
                                        {movie.poster && (
                                            <img
                                                src={movie.poster}
                                                alt={movie.title}
                                                className="w-16 h-24 rounded-lg object-cover shadow-lg border border-slate-700"
                                            />
                                        )}
                                        <div>
                                            <h3 className="font-bold text-white text-lg">{movie.title}</h3>
                                            {movie.release_date && (
                                                <p className="text-slate-400 text-sm">
                                                    Releases: {new Date(movie.release_date).toLocaleDateString('en-US', {
                                                        month: 'long',
                                                        day: 'numeric',
                                                        year: 'numeric'
                                                    })}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Prediction input area styled as secret envelope */}
                                <div className="px-6 pb-6">
                                    <AnimatePresence mode="wait">
                                        {isLocked ? (
                                            <motion.div
                                                key="locked"
                                                initial={{ opacity: 0, scale: 0.8 }}
                                                animate={{ opacity: 1, scale: 1 }}
                                                className="text-center py-12"
                                            >
                                                {/* Locked animation */}
                                                <motion.div
                                                    initial={{ scale: 1.5, rotate: -180 }}
                                                    animate={{ scale: 1, rotate: 0 }}
                                                    transition={{ type: "spring", damping: 10, stiffness: 100 }}
                                                    className="relative inline-flex items-center justify-center mb-6"
                                                >
                                                    <div className="absolute inset-0 bg-green-500/30 rounded-full blur-2xl animate-pulse" />
                                                    <div className="relative w-20 h-20 rounded-full bg-gradient-to-br from-green-500 to-emerald-600 flex items-center justify-center shadow-lg shadow-green-500/30">
                                                        <Lock className="w-10 h-10 text-white" />
                                                    </div>
                                                </motion.div>
                                                <motion.h3
                                                    initial={{ opacity: 0, y: 10 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{ delay: 0.3 }}
                                                    className="text-xl font-bold text-green-400 mb-2"
                                                >
                                                    Prediction Locked!
                                                </motion.h3>
                                                <motion.p
                                                    initial={{ opacity: 0 }}
                                                    animate={{ opacity: 1 }}
                                                    transition={{ delay: 0.5 }}
                                                    className="text-slate-400 text-sm"
                                                >
                                                    Sealed until you watch or review this movie.
                                                </motion.p>
                                            </motion.div>
                                        ) : isLocking ? (
                                            <motion.div
                                                key="locking"
                                                initial={{ opacity: 0 }}
                                                animate={{ opacity: 1 }}
                                                className="text-center py-12"
                                            >
                                                {/* Locking animation */}
                                                <motion.div
                                                    animate={{ rotate: 360 }}
                                                    transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                                                    className="relative inline-flex items-center justify-center mb-6"
                                                >
                                                    <div className="absolute inset-0 bg-amber-500/30 rounded-full blur-xl" />
                                                    <div className="relative w-20 h-20 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center">
                                                        <KeyRound className="w-10 h-10 text-white" />
                                                    </div>
                                                </motion.div>
                                                <h3 className="text-xl font-bold text-amber-400 mb-2">Sealing Vault...</h3>
                                                <p className="text-slate-400 text-sm">Encrypting your prediction</p>
                                            </motion.div>
                                        ) : (
                                            <motion.div
                                                key="input"
                                                initial={{ opacity: 0 }}
                                                animate={{ opacity: 1 }}
                                            >
                                                {/* Envelope-style input */}
                                                <div className="relative">
                                                    {/* Envelope flap decoration */}
                                                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[40px] border-r-[40px] border-b-[20px] border-l-transparent border-r-transparent border-b-slate-700/50" />

                                                    <div className="relative bg-slate-800/80 rounded-xl border border-slate-700 p-4 shadow-inner">
                                                        <label className="block text-sm font-medium text-slate-300 mb-2">
                                                            Your Secret Prediction
                                                        </label>
                                                        <textarea
                                                            value={predictionText}
                                                            onChange={(e) => setPredictionText(e.target.value)}
                                                            placeholder="I predict that..."
                                                            className="w-full h-32 bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500/50 resize-none"
                                                            maxLength={500}
                                                        />
                                                        <div className="flex justify-between items-center mt-2 text-xs text-slate-500">
                                                            <span>{predictionText.length}/500 characters</span>
                                                            <span className="flex items-center gap-1">
                                                                <Lock className="w-3 h-3" />
                                                                Sealed until release
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {error && (
                                                    <p className="text-red-400 text-sm mt-3">{error}</p>
                                                )}

                                                {/* Warning */}
                                                <div className="mt-4 p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                                                    <p className="text-amber-200/80 text-xs flex items-start gap-2">
                                                        <Lock className="w-4 h-4 flex-shrink-0 mt-0.5" />
                                                        <span>
                                                            <strong>Warning:</strong> Once locked, your prediction cannot be edited or deleted.
                                                            It will remain hidden until the movie releases.
                                                        </span>
                                                    </p>
                                                </div>

                                                {/* Lock button */}
                                                <Button
                                                    onClick={handleLockPrediction}
                                                    disabled={!predictionText.trim()}
                                                    className="w-full mt-6 h-14 text-lg font-bold bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white rounded-xl shadow-lg shadow-amber-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                                                >
                                                    <Lock className="w-5 h-5 mr-2" />
                                                    Lock Prediction
                                                </Button>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
