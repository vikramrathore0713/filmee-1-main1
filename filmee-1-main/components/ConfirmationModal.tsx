import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal, ModalContent } from './ui';

interface ConfirmationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    isDestructive?: boolean;
}

export function ConfirmationModal({
    isOpen,
    onClose,
    onConfirm,
    title,
    message,
    confirmText = "Confirm",
    cancelText = "Cancel",
    isDestructive = false
}: ConfirmationModalProps) {
    const pendingConfirmRef = React.useRef<(() => void) | null>(null);
    const isOpenRef = React.useRef(isOpen);
    isOpenRef.current = isOpen;
    const finishConfirmation = () => {
        const confirm = pendingConfirmRef.current;
        pendingConfirmRef.current = null;
        confirm?.();
    };
    return (
        <Modal isOpen={isOpen} onClose={onClose} onAfterClose={finishConfirmation} className="max-w-md" ariaLabel={title}>
            <ModalContent className="w-full border-border bg-card text-card-foreground">
                <div className="p-6">
                    <div className="flex items-start gap-4">
                        <div className={`shrink-0 rounded-full p-3 ${isDestructive ? 'bg-red-500/10 text-red-500' : 'bg-primary/10 text-primary'}`}>
                            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <h3 className="mb-2 text-lg font-bold text-foreground">{title}</h3>
                            <p className="text-sm leading-relaxed text-muted-foreground">{message}</p>
                        </div>
                    </div>
                </div>

                <div className="flex justify-end gap-3 border-t border-border bg-muted/35 px-6 py-4">
                    <button
                        type="button"
                        onClick={onClose}
                        className="min-h-11 rounded-xl px-4 text-sm font-bold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                        {cancelText}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            // Navigation or another modal close must wait for
                            // this confirmation's asynchronous history POP.
                            if (!isOpenRef.current || pendingConfirmRef.current) return;
                            pendingConfirmRef.current = onConfirm;
                            onClose();
                        }}
                        className={`min-h-11 rounded-xl px-4 text-sm font-bold text-white shadow-sm transition-[background-color,transform] active:scale-[0.97] ${isDestructive
                            ? 'bg-red-600 hover:bg-red-500'
                            : 'bg-primary hover:bg-primary/90'
                            }`}
                    >
                        {confirmText}
                    </button>
                </div>
            </ModalContent>
        </Modal>
    );
}
