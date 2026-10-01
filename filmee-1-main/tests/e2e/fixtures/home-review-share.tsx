import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../../../components/AuthProvider';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { PwaProvider } from '../../../components/PwaProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import { Layout } from '../../../components/Layout';
import Home from '../../../pages/Home';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import '../../../src/index.css';

// Browser tests substitute local account/feed providers; no real social writes.
window.history.replaceState(null, '', '/home');
installVisualViewportCssVariableSync();
createRoot(document.getElementById('root')!).render(
    <React.StrictMode><AuthProvider><NetworkProvider><ThemeProvider><PwaProvider>
        <BrowserRouter><Routes><Route element={<Layout />}>
            <Route path="/home" element={<Home />} />
        </Route></Routes></BrowserRouter>
    </PwaProvider></ThemeProvider></NetworkProvider></AuthProvider></React.StrictMode>,
);
