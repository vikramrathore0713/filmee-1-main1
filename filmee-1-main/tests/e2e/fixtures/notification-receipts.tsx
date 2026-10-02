import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../../../components/AuthProvider';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { PwaProvider } from '../../../components/PwaProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import { Layout } from '../../../components/Layout';
import Notifications from '../../../pages/Notifications';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import '../../../src/index.css';

// Browser tests provide a local account and mocked read receipts only.
window.history.replaceState(null, '', '/notifications');
installVisualViewportCssVariableSync();
createRoot(document.getElementById('root')!).render(
    <React.StrictMode><AuthProvider><NetworkProvider><ThemeProvider><PwaProvider>
        <BrowserRouter><Routes><Route element={<Layout />}>
            <Route path="/notifications" element={<Notifications />} />
        </Route></Routes></BrowserRouter>
    </PwaProvider></ThemeProvider></NetworkProvider></AuthProvider></React.StrictMode>,
);
