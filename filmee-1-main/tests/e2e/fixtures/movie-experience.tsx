// Real movie/weekly pages and service; isolated account callbacks make no social writes.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { BottomNavigation } from '../../../components/BottomNavigation';
import { mockDb } from '../../../mockDb';
import Experience from '../../../pages/Experience';
import MovieDetails from '../../../pages/MovieDetails';
import MovieExperience from '../../../pages/MovieExperience';
import '../../../src/index.css';

mockDb.getUserMovieStatus = async () => null;
mockDb.getMovieReviews = async () => [];
mockDb.getMe = async () => null;

const initialPath = new URLSearchParams(window.location.search).get('path') || '/experience';
createRoot(document.getElementById('root')!).render(
    <MemoryRouter initialEntries={[initialPath]}>
        <nav aria-label="Fixture routes" className="flex flex-wrap gap-3 p-3 text-xs text-white">
            <Link to="/experience">Weekly guide</Link>
            <Link to="/movie/1395215">Movie details: Sigma</Link>
            <Link to="/movie/999999">Unlisted movie</Link>
            <Link to="/tv/1395215">Series with same ID</Link>
        </nav>
        <div className="lg:pl-[var(--app-navigation-width)]">
            <Routes>
                <Route path="/experience" element={<Experience />} />
                <Route path="/movie/:id" element={<MovieDetails />} />
                <Route path="/tv/:id" element={<MovieDetails />} />
                <Route path="/movie/:id/experience" element={<MovieExperience />} />
            </Routes>
        </div>
        <BottomNavigation />
    </MemoryRouter>,
);
