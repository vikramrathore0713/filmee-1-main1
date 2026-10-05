import { useEffect, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ user: null as null | { id: string }, mounts: 0, unmounts: 0 }));
vi.mock('../components/AuthProvider', () => ({ useAuth: () => ({ user: session.user, loading: false }) }));
import { MemberLandingBoundary } from '../components/MemberLandingBoundary';

function Home() {
    const [expanded, setExpanded] = useState(false);
    const navigate = useNavigate();
    useEffect(() => { session.mounts++; return () => { session.unmounts++; }; }, []);
    return <main><button onClick={() => setExpanded(true)}>Expand review</button>
        {expanded && <p>My expanded reading position</p>}
        <button onClick={() => navigate(-1)}>Browser Back</button></main>;
}
function Fixture() {
    const location = useLocation();
    return <><output aria-label="Browser URL">{location.pathname}{location.search}</output>
        <MemberLandingBoundary location={location}>{rendered => <Routes location={rendered}>
            <Route path="/" element={<h1>Landing</h1>} />
            <Route path="/home" element={<Home />} />
        </Routes>}</MemberLandingBoundary></>;
}

describe('signed-in landing history', () => {
    beforeEach(() => { session.user = { id: 'member' }; session.mounts = 0; session.unmounts = 0; });

    it('replaces an older landing entry before Home unmounts, retaining expanded state', () => {
        render(<MemoryRouter initialEntries={['/', '/home']} initialIndex={1}><Fixture /></MemoryRouter>);
        fireEvent.click(screen.getByRole('button', { name: 'Expand review' }));
        const main = screen.getByRole('main');
        fireEvent.click(screen.getByRole('button', { name: 'Browser Back' }));
        expect(screen.getByLabelText('Browser URL')).toHaveTextContent('/home');
        expect(screen.getByRole('main')).toBe(main);
        expect(screen.getByText('My expanded reading position')).toBeVisible();
        expect(session.mounts).toBe(1);
        expect(session.unmounts).toBe(0);
    });

    it('starts signed-in launches in Home without mounting landing', () => {
        render(<MemoryRouter initialEntries={['/']}><Fixture /></MemoryRouter>);
        expect(screen.getByLabelText('Browser URL')).toHaveTextContent('/home');
        expect(screen.queryByRole('heading', { name: 'Landing' })).not.toBeInTheDocument();
        expect(session.mounts).toBe(1);
    });

    it('keeps the public landing flow for signed-out members', () => {
        session.user = null;
        render(<MemoryRouter initialEntries={['/']}><Fixture /></MemoryRouter>);
        expect(screen.getByRole('heading', { name: 'Landing' })).toBeVisible();
        expect(session.mounts).toBe(0);
    });

    it.each(['resetPassword', 'action'])('preserves the %s email-action landing URL', (mode) => {
        render(<MemoryRouter initialEntries={[`/?mode=${mode}&oobCode=test-code`]}><Fixture /></MemoryRouter>);
        expect(screen.getByRole('heading', { name: 'Landing' })).toBeVisible();
        expect(screen.getByLabelText('Browser URL')).toHaveTextContent(`/?mode=${mode}&oobCode=test-code`);
        expect(session.mounts).toBe(0);
    });
});
