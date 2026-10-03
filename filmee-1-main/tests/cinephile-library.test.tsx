import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CinephileLibrary from '../pages/CinephileLibrary';

const { getDatasetMock } = vi.hoisted(() => ({ getDatasetMock: vi.fn() }));

vi.mock('../services/cinephileDataService', async (importOriginal) => {
    const original = await importOriginal<typeof import('../services/cinephileDataService')>();
    return { ...original, getCinephileDataset: getDatasetMock };
});

describe('Cinephile Library', () => {
    beforeEach(() => {
        getDatasetMock.mockReset();
        getDatasetMock.mockResolvedValue({
            definition: {
                id: 'imax-movies',
                title: 'IMAX Movie Presentations',
                shortTitle: 'IMAX Movies',
                description: 'Technical presentation data.',
                category: 'Movies',
                csvUrl: 'https://example.com/data.csv',
                sourceUrl: 'https://example.com/source',
            },
            headers: ['Movie Name', 'Non-IMAX Venue Ratio', 'IMAX 1.43:1 Venue Ratio'],
            rows: [
                { 'Movie Name': 'Dune: Part One', 'Non-IMAX Venue Ratio': '2.39:1', 'IMAX 1.43:1 Venue Ratio': '1.43:1 & 1.90:1' },
                { 'Movie Name': 'Blade Runner 2049', 'Non-IMAX Venue Ratio': '2.39:1', 'IMAX 1.43:1 Venue Ratio': '' },
            ],
            lastModified: '2026-09-24T20:53:13.000Z',
        });
    });

    it('renders searchable technical records and source attribution', async () => {
        render(<MemoryRouter initialEntries={['/experience/library']}><CinephileLibrary /></MemoryRouter>);

        expect(await screen.findByRole('heading', { name: 'IMAX Movie Presentations' })).toBeInTheDocument();
        expect(screen.getAllByText('Dune: Part One').length).toBeGreaterThan(0);
        expect(screen.getByRole('link', { name: /View original source/i })).toHaveAttribute('href', 'https://example.com/source');

        fireEvent.change(screen.getByRole('textbox', { name: 'Search this list' }), { target: { value: 'blade' } });
        expect(screen.queryAllByText('Dune: Part One')).toHaveLength(0);
        expect(screen.getAllByText('Blade Runner 2049').length).toBeGreaterThan(0);
        expect(screen.getByText('1 of 2 records')).toBeInTheDocument();
    });

    it('ignores an old list that completes after switching lists', async () => {
        let resolveOld!: (value: unknown) => void;
        const definition = { id: 'indian-imax-dmr', title: 'Current list', shortTitle: 'Current', description: '', category: 'Movies', sourceUrl: 'https://example.com' };
        getDatasetMock.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
            .mockResolvedValueOnce({ definition, headers: ['Movie'], rows: [{ Movie: 'Current film' }] });
        render(<MemoryRouter><CinephileLibrary /></MemoryRouter>);
        fireEvent.click(screen.getByRole('button', { name: 'Indian IMAX DMR' }));
        await screen.findAllByText('Current film');
        expect(getDatasetMock.mock.calls[0][1].aborted).toBe(true);
        await act(async () => resolveOld({ definition: { ...definition, title: 'Old list' }, headers: ['Movie'], rows: [{ Movie: 'Stale film' }] }));
        expect(screen.queryByText('Stale film')).not.toBeInTheDocument();
        expect(screen.getAllByText('Current film').length).toBeGreaterThan(0);
    });

    it('retries the current list in place after a failure', async () => {
        const dataset = await getDatasetMock();
        getDatasetMock.mockReset().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(dataset);
        render(<MemoryRouter><CinephileLibrary /></MemoryRouter>);
        fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
        await screen.findAllByText('Dune: Part One');
        expect(getDatasetMock).toHaveBeenCalledTimes(2);
    });
});
