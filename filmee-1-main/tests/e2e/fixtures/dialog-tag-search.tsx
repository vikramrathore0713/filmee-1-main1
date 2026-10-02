import React from 'react';
import { createRoot } from 'react-dom/client';
import { ComposeDialog } from '../../../components/ComposeDialog';
import { PwaProvider } from '../../../components/PwaProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import '../../../src/index.css';

createRoot(document.getElementById('root')!).render(
    <ThemeProvider><PwaProvider>
        <ComposeDialog
            isOpen
            initialKind="dialog"
            manageModalHistory={false}
            onClose={() => undefined}
            onSubmit={() => undefined}
        />
    </PwaProvider></ThemeProvider>,
);
