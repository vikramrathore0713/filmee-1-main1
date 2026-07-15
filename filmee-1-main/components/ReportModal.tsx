import React, { useState } from 'react';
import { X, Flag, Loader2 } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { getUserFacingError } from '../utils/userFacingError';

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
    const [submitError, setSubmitError] = useState('');

    const handleSubmit = async () => {
        if (!selectedReason) return;

        setSubmitError('');
        setIsSubmitting(true);
        try {
            await onSubmit(selectedReason);
            setSelectedReason(null);
            onClose();
        } catch (error) {
            console.error("Failed to submit report:", error);
            setSubmitError(getUserFacingError(error, 'We could not submit your report. Please try again.'));
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} closeDisabled={isSubmitting} ariaLabel="Report content" className="max-w-md">
            <ModalContent className="max-w-md w-full bg-[#1e293b] border border-slate-700 rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-slate-700 flex justify-between items-center">
                    <h3 className="font-bold text-lg text-white">Report Content</h3>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={onClose}
                        disabled={isSubmitting}
                        aria-label="Close report dialog"
                        className="text-slate-400 hover:text-white"
                    >
                        <X className="w-5 h-5" aria-hidden="true" />
                    </Button>
                </div>

                <div className="p-6">
                    <fieldset disabled={isSubmitting}>
                        <legend className="text-slate-300 mb-4 font-medium">Why are you reporting this?</legend>
                        <div className="space-y-3">
                            {REPORT_REASONS.map((reason) => (
                                <label
                                    key={reason}
                                    className={`flex min-h-11 cursor-pointer items-center justify-between rounded-xl border p-4 transition-all focus-within:ring-2 focus-within:ring-blue-400 focus-within:ring-offset-2 focus-within:ring-offset-slate-900 ${selectedReason === reason
                                            ? 'bg-blue-500/10 border-blue-500 text-blue-400'
                                            : 'bg-slate-800/50 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-600'
                                        }`}
                                >
                                    <input
                                        type="radio"
                                        name="report-reason"
                                        value={reason}
                                        checked={selectedReason === reason}
                                        onChange={() => {
                                            setSelectedReason(reason);
                                            setSubmitError('');
                                        }}
                                        className="sr-only"
                                    />
                                    <span className="font-medium">{reason}</span>
                                    {selectedReason === reason && <span className="w-3 h-3 rounded-full bg-blue-500" aria-hidden="true" />}
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    {submitError && (
                        <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
                            {submitError}
                        </p>
                    )}

                    <div className="sr-only" role="status" aria-live="polite">
                        {isSubmitting ? 'Submitting report.' : ''}
                    </div>

                    <div className="mt-8 flex justify-end gap-3">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={onClose}
                            disabled={isSubmitting}
                            className="text-slate-400 hover:text-white"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={handleSubmit}
                            disabled={!selectedReason || isSubmitting}
                            aria-busy={isSubmitting}
                            className="bg-red-500 hover:bg-red-600 text-white rounded-full px-6 font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                        >
                            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Flag className="w-4 h-4" aria-hidden="true" />}
                            {isSubmitting ? 'Submitting...' : 'Submit Report'}
                        </Button>
                    </div>
                </div>
            </ModalContent>
        </Modal>
    );
}
