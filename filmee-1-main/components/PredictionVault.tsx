import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, X, Shield, KeyRound } from 'lucide-react';
import { Button, Modal, ModalContent } from './ui';
import { mockDb } from '../mockDb';
import { getUserFacingError } from '../utils/userFacingError';
import { formatCalendarDate } from '../utils/dateUtils';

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
            backdropClassName="bg-black/70"
        >
            <div className="relative">
                            <div className="absolute -inset-1 rounded-3xl bg-primary/15 blur-xl" aria-hidden="true" />

                            <ModalContent className="relative rounded-2xl border border-border bg-surface p-0 shadow-2xl">

                                <div className="relative shrink-0 border-b border-border bg-muted/35 p-6">
                                    <button
                                        type="button"
                                        onClick={handleClose}
                                        disabled={isLocking}
                                        aria-label="Close Prediction Vault"
                                        className="pressable absolute right-4 top-4 rounded-full p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
                                    >
                                        <X className="w-5 h-5" aria-hidden="true" />
                                    </button>

                                    <div className="flex items-center gap-4">
                                        <div className="relative">
                                            <div className="absolute -inset-2 rounded-full bg-primary/15 blur-lg" />
                                            <div className="relative flex h-14 w-14 items-center justify-center rounded-xl bg-primary/12 text-primary">
                                                <Shield className="h-7 w-7" aria-hidden="true" />
                                            </div>
                                        </div>
                                        <div>
                                            <h2 className="text-xl font-bold text-foreground">Prediction Vault</h2>
                                            <p className="text-sm text-muted-foreground">Save a theory before you watch</p>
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
                                                className="h-24 w-16 rounded-lg border border-border object-cover shadow-lg"
                                            />
                                        )}
                                        <div>
                                            <h3 className="text-lg font-bold text-foreground">{movie.title}</h3>
                                            {movie.release_date && (
                                                <p className="text-sm text-muted-foreground">
                                                    Releases: {formatCalendarDate(movie.release_date)}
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
                                                    className="text-sm text-muted-foreground"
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
                                                    <div className="absolute inset-0 rounded-full bg-primary/25 blur-xl" />
                                                    <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                                        <KeyRound className="h-10 w-10" aria-hidden="true" />
                                                    </div>
                                                </motion.div>
                                                <h3 className="mb-2 text-xl font-bold text-foreground">Saving prediction...</h3>
                                                <p className="text-sm text-muted-foreground">This may take a moment.</p>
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
                                                <div className="relative">
                                                    <div className="relative rounded-xl border border-border bg-muted/35 p-4">
                                                        <label htmlFor="prediction-text" className="mb-2 block text-sm font-medium text-foreground">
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
                                                            className="h-32 w-full resize-none rounded-lg border border-border bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/50"
                                                            maxLength={500}
                                                            aria-describedby={`prediction-character-count prediction-immutability-note${error ? ' prediction-error' : ''}`}
                                                            aria-invalid={Boolean(error)}
                                                        />
                                                        <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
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
                                                <div id="prediction-immutability-note" className="mt-4 rounded-lg border border-primary/20 bg-primary/[0.07] p-3">
                                                    <p className="flex items-start gap-2 text-xs text-muted-foreground">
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
                                                    className="mt-6 h-14 w-full rounded-xl text-lg font-bold"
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
