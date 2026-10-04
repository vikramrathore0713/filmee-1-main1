import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';

const tmdb = vi.hoisted(() => ({ fetchTMDB: vi.fn(), readTMDBCache: vi.fn() }));
vi.mock('../services/tmdbService', () => tmdb);
vi.mock('../mockDb', () => ({ TMDB_IMAGE_BASE: '/images', TMDB_BACKDROP_BASE: '/images' }));
import PersonDetails from '../pages/PersonDetails';

const person = (name: string) => ({ id: 1, name, biography: 'Biography', combined_credits: { cast: [], crew: [] } });
const mount = () => render(<MemoryRouter initialEntries={['/person/1']}>
    <Link to="/person/2">Next person</Link>
    <Routes><Route path="/person/:id" element={<PersonDetails />} /></Routes>
</MemoryRouter>);
beforeEach(() => { tmdb.fetchTMDB.mockReset(); tmdb.readTMDBCache.mockReset(); });

it('keeps the next person visible when an old route resolves late', async () => {
    let resolveFirst!: (value: unknown) => void;
    tmdb.fetchTMDB.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
        .mockResolvedValueOnce(person('Second person'));
    mount();
    expect(screen.getByRole('status', { name: 'Loading person details' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeEnabled();
    fireEvent.click(screen.getByRole('link', { name: 'Next person' }));
    await screen.findByRole('heading', { name: 'Second person' });
    expect(tmdb.fetchTMDB.mock.calls[0][2].aborted).toBe(true);
    await act(async () => resolveFirst(person('Old person')));
    expect(screen.queryByText('Old person')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Second person' })).toBeVisible();
});

it('uses warm details without a skeleton and keeps them through refresh failure', async () => {
    tmdb.readTMDBCache.mockReturnValue(person('Cached person'));
    tmdb.fetchTMDB.mockRejectedValue(new Error('offline'));
    mount();
    expect(screen.getByRole('heading', { name: 'Cached person' })).toBeVisible();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await act(async () => {});
    expect(screen.getByRole('heading', { name: 'Cached person' })).toBeVisible();
});

it('retries a cold failure without reloading the app', async () => {
    tmdb.fetchTMDB.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(person('Recovered person'));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await screen.findByRole('heading', { name: 'Recovered person' });
    expect(tmdb.fetchTMDB).toHaveBeenCalledTimes(2);
});

it('retains decoded person content on reconnect when the external cache has expired', async () => {
    tmdb.fetchTMDB.mockResolvedValueOnce(person('Already loaded person')).mockImplementationOnce(() => new Promise(() => {}));
    mount();
    const title = await screen.findByRole('heading', {name:'Already loaded person'});
    await act(async () => window.dispatchEvent(new Event('filmee:network-restored')));
    expect(tmdb.fetchTMDB).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('heading', {name:'Already loaded person'})).toBe(title);
    expect(screen.queryByRole('status', {name:'Loading person details'})).not.toBeInTheDocument();
});
