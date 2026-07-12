import React, { useState } from 'react';
import { X, Flag, Loader2 } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';

interface ReportModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (reason: string) => Promise<void>;
}

const REPORT_REASONS = [
    "Spam or Bot Activity",
    "Hate Speech or Harassment",
    "Nudity or Sexual Content",
    "Violence or Illegal Content"
];

export function ReportModal({ isOpen, onClose, onSubmit }: ReportModalProps) {
    const [selectedReason, setSelectedReason] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async () => {
        if (!selectedReason) return;

        setIsSubmitting(true);
        try {
            await onSubmit(selectedReason);
            onClose();
        } catch (error) {
            console.error("Failed to submit report:", error);
        } finally {
            setIsSubmitting(false);
            setSelectedReason(null);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose}>
            <ModalContent className="max-w-md w-full bg-[#1e293b] border border-slate-700 rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-slate-700 flex justify-between items-center">
                    <h3 className="font-bold text-lg text-white">Report Content</h3>
                    <Button variant="ghost" size="icon" onClick={onClose} className="text-slate-400 hover:text-white">
                        <X className="w-5 h-5" />
                    </Button>
                </div>

                <div className="p-6">
                    <h4 className="text-slate-300 mb-4 font-medium">Why are you reporting this?</h4>

                    <div className="space-y-3">
                        {REPORT_REASONS.map((reason) => (
                            <div
                                key={reason}
                                onClick={() => setSelectedReason(reason)}
                                className={`p-4 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${selectedReason === reason
                                        ? 'bg-blue-500/10 border-blue-500 text-blue-400'
                                        : 'bg-slate-800/50 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-600'
                                    }`}
                            >
                                <span className="font-medium">{reason}</span>
                                {selectedReason === reason && <div className="w-3 h-3 rounded-full bg-blue-500" />}
                            </div>
                        ))}
                    </div>

                    <div className="mt-8 flex justify-end gap-3">
                        <Button
                            variant="ghost"
                            onClick={onClose}
                            className="text-slate-400 hover:text-white"
                        >
                            Cancel
                        </Button>
                        <Button
                            onClick={handleSubmit}
                            disabled={!selectedReason || isSubmitting}
                            className="bg-red-500 hover:bg-red-600 text-white rounded-full px-6 font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                        >
                            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flag className="w-4 h-4" />}
                            Submit Report
                        </Button>
                    </div>
                </div>
            </ModalContent>
        </Modal>
    );
}
