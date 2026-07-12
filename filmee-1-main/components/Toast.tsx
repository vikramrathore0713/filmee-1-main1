import React, { useEffect, useState } from 'react';
import { X, CheckCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface ToastProps {
    message: string;
    isVisible: boolean;
    onClose: () => void;
    duration?: number; // Auto-dismiss duration in ms, default 2000
}

export function Toast({ message, isVisible, onClose, duration = 2000 }: ToastProps) {
    useEffect(() => {
        if (isVisible && duration > 0) {
            const timer = setTimeout(() => {
                onClose();
            }, duration);
            return () => clearTimeout(timer);
        }
    }, [isVisible, duration, onClose]);

    return (
        <AnimatePresence>
            {isVisible && (
                <motion.div
                    initial={{ opacity: 0, y: 50, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 20, scale: 0.95 }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="fixed bottom-[calc(var(--app-navigation-inset)+0.75rem)] left-1/2 z-[var(--z-toast)] w-full max-w-md -translate-x-1/2 px-4 lg:bottom-6"
                >
                    <div className="bg-gradient-to-r from-green-600/95 to-green-500/95 backdrop-blur-sm text-white px-4 py-3 rounded-xl shadow-lg shadow-green-900/30 border border-green-400/30 flex items-center gap-3">
                        <CheckCircle className="w-5 h-5 text-green-200 flex-shrink-0" />
                        <span className="flex-1 text-sm font-medium">{message}</span>
                        <button
                            onClick={onClose}
                            className="p-1 hover:bg-white/20 rounded-full transition-colors flex-shrink-0"
                            aria-label="Close notification"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
