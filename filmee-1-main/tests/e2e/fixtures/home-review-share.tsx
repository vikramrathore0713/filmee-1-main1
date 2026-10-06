import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../../../components/AuthProvider';
import { NetworkProvider } from '../../../components/NetworkProvider';
import { PwaProvider } from '../../../components/PwaProvider';
import { ThemeProvider } from '../../../components/ThemeContext';
import { Layout } from '../../../components/Layout';
import { ReviewRouteStack } from '../../../components/ReviewRouteStack';
import Home from '../../../pages/Home';
import Compose from '../../../pages/Compose';
import { installVisualViewportCssVariableSync } from '../../../utils/visualViewport';
import '../../../src/index.css';

// Browser tests substitute local account/feed providers; no real social writes.
window.history.replaceState(null, '', '/home');
installVisualViewportCssVariableSync();
createRoot(document.getElementById('root')!).render(
    <React.StrictMode><AuthProvider><NetworkProvider><ThemeProvider><PwaProvider>
        <BrowserRouter><ReviewRouteStack>{location => <Routes location={location}><Route element={<Layout />}>
            <Route path="/home" element={<Home />} />
            <Route path="/compose" element={<Compose />} />
        </Route></Routes>}</ReviewRouteStack></BrowserRouter>
    </PwaProvider></ThemeProvider></NetworkProvider></AuthProvider></React.StrictMode>,
);
