// Isolated Vite test entry; renders the real Experience page without authentication.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { BottomNavigation } from '../../../components/BottomNavigation';
import Experience from '../../../pages/Experience';
import '../../../src/index.css';

createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={['/experience']}>
    <div className="lg:pl-[var(--app-navigation-width)]"><Experience /></div>
    <BottomNavigation />
  </MemoryRouter>,
);
