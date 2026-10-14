import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import BmsTracker from '../../../pages/BmsTracker';
import '../../../src/index.css';
createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={['/bms-tracker']}><Routes><Route path="/bms-tracker" element={<BmsTracker/>}/><Route path="/movie/:id" element={<h1>Public movie detail</h1>}/><Route path="/" element={<h1>Filmee</h1>}/></Routes></MemoryRouter>);
