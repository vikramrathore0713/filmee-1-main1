import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Search from '../../../pages/Search';
import { BottomNavigation } from '../../../components/BottomNavigation';
import { RouteScrollRestoration } from '../../../components/RouteScrollRestoration';
import '../../../src/index.css';

function Destination() {
    const location = useLocation();
    const navigate = useNavigate();
    return <main><h1>{location.pathname}</h1><button onClick={() => navigate(-1)}>Back to results</button></main>;
}

createRoot(document.getElementById('root')!).render(
    <MemoryRouter initialEntries={[`/search${window.location.search}`]}>
        <RouteScrollRestoration />
        <div className="lg:pl-[var(--app-navigation-width)]"><Routes>
            <Route path="/search" element={<Search />} />
            <Route path="*" element={<Destination />} />
        </Routes></div>
        <BottomNavigation />
    </MemoryRouter>,
);
