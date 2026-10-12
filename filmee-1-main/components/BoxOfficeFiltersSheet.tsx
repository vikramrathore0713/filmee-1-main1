import React from 'react';
import { X } from 'lucide-react';
import { Modal } from './ui';

export function BoxOfficeFiltersSheet({ isOpen, onClose, excluded, onExcludedChange }: {
    isOpen: boolean; onClose: () => void; excluded: boolean; onExcludedChange: (value: boolean) => void;
}) {
    return <Modal isOpen={isOpen} onClose={onClose} bottomSheet ariaLabel="Booking filters" className="bo-options-dialog">
        <section className="bo-options-sheet" data-modal-scroll>
            <div className="bo-sheet-handle" aria-hidden="true"/>
            <header><h2>Booking filters</h2><button type="button" aria-label="Close booking filters" onClick={onClose}><X size={20} aria-hidden="true"/></button></header>
            <label className="bo-seat-option"><span>Exclude seats blocked by cinemas</span><input type="checkbox" checked={excluded} onChange={event => onExcludedChange(event.target.checked)}/></label>
            <button type="button" className="bo-sheet-done" onClick={onClose}>Done</button>
        </section>
    </Modal>;
}
