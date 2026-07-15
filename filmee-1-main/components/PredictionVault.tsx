import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, X, Shield, KeyRound } from 'lucide-react';
import { Button, Modal, ModalContent } from './ui';
import { mockDb } from '../mockDb';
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
    const closeTimerRef = useRef<number | null>(null);
    const operationRef = useRef(0);

    const clearCloseTimer = () => {
        if (closeTimerRef.current === null) return;
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
    };

    useEffect(() => () => {
        operationRef.current += 1;
        clearCloseTimer();
    }, []);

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
        const operation = ++operationRef.current;

        try {
            await mockDb.createPrediction(
                movie.id,
                movie.title,
                predictionText.trim(),
                movie.poster,
                movie.media_type || 'movie'
            );
            if (operation !== operationRef.current) return;

            // Keep the success state visible briefly, but cancel this delayed
            // close if the dialog is dismissed or reused before it fires.
            setIsLocking(false);
            setIsLocked(true);
            clearCloseTimer();
            closeTimerRef.current = window.setTimeout(() => {
                closeTimerRef.current = null;
                onSuccess?.();
                handleClose();
            }, 2000);
        } catch (err: any) {
            if (operation !== operationRef.current) return;
            console.error('Failed to lock prediction:', err);
            setError(getUserFacingError(err, 'We could not save that prediction. Please try again.'));
            setIsLocking(false);
        }
    };

    const handleClose = () => {
        operationRef.current += 1;
        clearCloseTimer();
        setPredictionText('');
        setIsLocking(false);
        setIsLocked(false);
        setError('');
        onClose();
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={handleClose}
            closeDisabled={isLocking}
            ariaLabel={`Prediction Vault for ${movie.title}`}
            className="max-w-lg"
            backdropClassName="bg-black/80"
        >
            {/* Vault Container */}
            <div className="relative">
                            {/* Outer glow effect */}
                            <div className="absolute -inset-1 bg-gradient-to-br from-amber-500/30 via-orange-600/20 to-red-500/30 rounded-3xl blur-xl" />

                            {/* Main vault card */}
                            <ModalContent className="relative rounded-2xl border-2 border-amber-500/30 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-0 shadow-2xl">

                                {/* Vault header with metallic effect */}
                                <div className="relative shrink-0 bg-gradient-to-r from-amber-900/40 via-amber-800/30 to-amber-900/40 p-6 border-b border-amber-500/20">
                                    {/* Close button */}
                                    <button
                                        type="button"
                                        onClick={handleClose}
                                        disabled={isLocking}
                                        aria-label="Close Prediction Vault"
                                        className="absolute top-4 right-4 p-2 rounded-full bg-slate-800/50 hover:bg-slate-700/50 text-slate-400 hover:text-white transition-colors disabled:opacity-50"
                                    >
                                        <X className="w-5 h-5" aria-hidden="true" />
                                    </button>

                                    {/* Vault icon */}
                                    <div className="flex items-center gap-4">
                                        <div className="relative">
                                            <div className="absolute -inset-2 bg-amber-500/20 rounded-full blur-lg" />
                                            <div className="relative w-14 h-14 rounded-xl bg-gradient-to-br from-amber-600 to-orange-700 flex items-center justify-center shadow-lg shadow-amber-500/20">
                                                <Shield className="w-7 h-7 text-amber-100" aria-hidden="true" />
                                            </div>
                                        </div>
                                        <div>
                                            <h2 className="text-xl font-bold text-amber-100">Prediction Vault</h2>
                                            <p className="text-amber-200/60 text-sm">Save a theory before you watch</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="min-h-0 flex-1 overflow-y-auto">
                                {/* Movie info */}
                                <div className="p-6 pb-4">
                                    <div className="flex items-center gap-4 mb-6">
                                        {movie.poster && (
                                            <img
                                                src={movie.poster}
                                                alt={`${movie.title} poster`}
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
                                                role="status"
                                                aria-live="polite"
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
                                                        <Lock className="w-10 h-10 text-white" aria-hidden="true" />
                                                    </div>
                                                </motion.div>
                                                <motion.h3
                                                    initial={{ opacity: 0, y: 10 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{ delay: 0.3 }}
                                                    className="text-xl font-bold text-green-400 mb-2"
                                                >
                                                    Prediction saved
                                                </motion.h3>
                                                <motion.p
                                                    initial={{ opacity: 0 }}
                                                    animate={{ opacity: 1 }}
                                                    transition={{ delay: 0.5 }}
                                                    className="text-slate-400 text-sm"
                                                >
                                                    It will be revealed when you mark this title watched or review it.
                                                </motion.p>
                                            </motion.div>
                                        ) : isLocking ? (
                                            <motion.div
                                                key="locking"
                                                initial={{ opacity: 0 }}
                                                animate={{ opacity: 1 }}
                                                className="text-center py-12"
                                                role="status"
                                                aria-live="polite"
                                            >
                                                {/* Locking animation */}
                                                <motion.div
                                                    animate={{ rotate: 360 }}
                                                    transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                                                    className="relative inline-flex items-center justify-center mb-6"
                                                >
                                                    <div className="absolute inset-0 bg-amber-500/30 rounded-full blur-xl" />
                                                    <div className="relative w-20 h-20 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center">
                                                        <KeyRound className="w-10 h-10 text-white" aria-hidden="true" />
                                                    </div>
                                                </motion.div>
                                                <h3 className="text-xl font-bold text-amber-400 mb-2">Saving prediction...</h3>
                                                <p className="text-slate-400 text-sm">This may take a moment.</p>
                                            </motion.div>
                                        ) : (
                                            <motion.form
                                                key="input"
                                                initial={{ opacity: 0 }}
                                                animate={{ opacity: 1 }}
                                                onSubmit={(event) => {
                                                    event.preventDefault();
                                                    void handleLockPrediction();
                                                }}
                                            >
                                                {/* Envelope-style input */}
                                                <div className="relative">
                                                    {/* Envelope flap decoration */}
                                                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[40px] border-r-[40px] border-b-[20px] border-l-transparent border-r-transparent border-b-slate-700/50" />

                                                    <div className="relative bg-slate-800/80 rounded-xl border border-slate-700 p-4 shadow-inner">
                                                        <label htmlFor="prediction-text" className="block text-sm font-medium text-slate-300 mb-2">
                                                            Your prediction
                                                        </label>
                                                        <textarea
                                                            id="prediction-text"
                                                            value={predictionText}
                                                            onChange={(e) => {
                                                                setPredictionText(e.target.value);
                                                                if (error) setError('');
                                                            }}
                                                            placeholder="I predict that..."
                                                            className="w-full h-32 bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500/50 resize-none"
                                                            maxLength={500}
                                                            aria-describedby={`prediction-character-count prediction-immutability-note${error ? ' prediction-error' : ''}`}
                                                            aria-invalid={Boolean(error)}
                                                        />
                                                        <div className="flex justify-between items-center mt-2 text-xs text-slate-500">
                                                            <span id="prediction-character-count">{predictionText.length}/500 characters</span>
                                                            <span className="flex items-center gap-1">
                                                                <Lock className="w-3 h-3" aria-hidden="true" />
                                                                Hidden until watched or reviewed
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {error && (
                                                    <p id="prediction-error" role="alert" className="text-red-400 text-sm mt-3">{error}</p>
                                                )}

                                                {/* Warning */}
                                                <div id="prediction-immutability-note" className="mt-4 p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                                                    <p className="text-amber-200/80 text-xs flex items-start gap-2">
                                                        <Lock className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
                                                        <span>
                                                            After saving, the prediction text cannot be edited. It stays hidden until you mark this title watched or review it.
                                                        </span>
                                                    </p>
                                                </div>

                                                {/* Lock button */}
                                                <Button
                                                    type="submit"
                                                    disabled={!predictionText.trim()}
                                                    className="w-full mt-6 h-14 text-lg font-bold bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white rounded-xl shadow-lg shadow-amber-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                                                >
                                                    <Lock className="w-5 h-5 mr-2" aria-hidden="true" />
                                                    Save Prediction
                                                </Button>
                                            </motion.form>
                                        )}
                                    </AnimatePresence>
                                </div>
                                </div>
                            </ModalContent>
            </div>
        </Modal>
    );
}
