import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookMyShowInterests } from '../components/movie-details/BookMyShowInterests';
import { RouteVisibility } from '../components/RouteVisibility';
import { BMS_MANUAL_REFRESH_KEY, validateInterests } from '../services/bookMyShowService';
import { now, sourceUrl } from './helpers/bookmyshow';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../services/bookMyShowService', async original => ({ ...await original(), getBookMyShowInterests: api.get }));
const listing = { eventId: 'ET00518674', title: 'Jailer 2', sourceUrl, publishedCount: '206K+', releaseDate: '2026-10-15', languages: ['Tamil', 'Telugu'], checkedAt: now.toISOString() };
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); api.get.mockReset(); });
afterEach(() => vi.useRealTimers());

describe('BookMyShow movie detail section', () => {
    it('renders a separate source-labelled count and official link', async () => {
        api.get.mockResolvedValue({ status: 'available', listings: [listing] });
        render(<BookMyShowInterests movieId="1234139" releaseDate="2026-10-15" />);
        await act(async () => {});
        expect(screen.getByRole('region', { name: 'BookMyShow interest' })).toHaveTextContent('206K+ interested');
        expect(screen.getByRole('region')).toHaveTextContent('206K+ interested on BookMyShow');
        expect(screen.getByRole('link')).toHaveAttribute('href', sourceUrl);
        expect(screen.getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer');
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
    it('keeps language listing counts separate and preserves the rounded count format', async () => {
        api.get.mockResolvedValue({ status: 'available', listings: [listing, { ...listing, eventId: 'ET00429213', sourceUrl:sourceUrl.replace('jailer-2/ET00518674','rajini-the-jailer-2/ET00429213'),title: 'Rajini: The Jailer 2', publishedCount: '145K+', languages: ['Hindi'] }] });
        render(<BookMyShowInterests movieId="1234139" releaseDate="2026-10-15" />);
        await act(async () => {});
        expect(screen.getByRole('region')).toHaveTextContent('206K+');
        expect(screen.getByRole('region')).toHaveTextContent('145K+');
        expect(screen.getByRole('region')).not.toHaveTextContent('351K');
        expect(screen.getAllByRole('link')).toHaveLength(2);
    });
    it('does not request counts for released, undated, or distant films', () => {
        for (const date of ['2026-10-11', undefined, '2027-04-12']) {
            const view = render(<BookMyShowInterests movieId="1234139" releaseDate={date} />);
            expect(view.queryByRole('region')).not.toBeInTheDocument(); view.unmount();
        }
        expect(api.get).not.toHaveBeenCalled();
    });
    it('cancels lookup when navigation hides the route and does not show the previous film data', async () => {
        let signal: AbortSignal;
        let finish: (data: unknown) => void;
        api.get.mockImplementation((_id, requestSignal) => { signal = requestSignal; return new Promise(resolve => { finish = resolve; }); });
        const { rerender } = render(<RouteVisibility value={true}><BookMyShowInterests movieId="1234139" releaseDate="2026-10-15" /></RouteVisibility>);
        rerender(<RouteVisibility value={false}><BookMyShowInterests movieId="1234139" releaseDate="2026-10-15" /></RouteVisibility>);
        expect(signal!.aborted).toBe(true);
        await act(async () => finish!({ status: 'available', listings: [listing] }));
        expect(screen.queryByText('206K+')).not.toBeInTheDocument();
        expect(api.get).toHaveBeenCalledTimes(1);
    });
    it('does not imply zero interest or success when the source is unavailable', async () => {
        api.get.mockRejectedValue(new Error('Unavailable'));
        render(<BookMyShowInterests movieId="1234139" releaseDate="2026-10-15" />);
        await act(async () => {});
        expect(screen.queryByRole('region', { name: 'BookMyShow interest' })).not.toBeInTheDocument();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });
    it('labels retained observations as last checked instead of live', async () => {
        api.get.mockResolvedValue({ status: 'stale', listings: [listing] });
        render(<BookMyShowInterests movieId="1234139" releaseDate="2026-10-15" />);
        await act(async () => {});
        expect(screen.getByRole('region')).toHaveTextContent('Last checked');
    });
    it('refreshes an already-open page at the shared fixed-EST boundary instead of retaining old counts',async()=>{
        const start=new Date('2026-10-11T14:59:00Z');vi.setSystemTime(start);
        api.get.mockResolvedValueOnce({status:'available',listings:[{...listing,checkedAt:start.toISOString()}]})
            .mockResolvedValue({status:'available',listings:[{...listing,publishedCount:'223K+',checkedAt:'2026-10-11T15:00:00Z'}]});
        render(<BookMyShowInterests movieId="1234139" releaseDate="2026-10-15"/>);await act(async()=>{});
        expect(screen.getByRole('region')).toHaveTextContent('206K+');
        await act(async()=>vi.advanceTimersByTimeAsync(60_001));
        expect(api.get).toHaveBeenCalledTimes(2);expect(screen.getByRole('region')).toHaveTextContent('223K+');
    });
    it('updates an open movie detail when another tab completes a shared refresh',async()=>{
        api.get.mockResolvedValueOnce({status:'available',listings:[listing]})
            .mockResolvedValue({status:'available',listings:[{...listing,publishedCount:'223K+'}]});
        const view=render(<BookMyShowInterests movieId="1234139" releaseDate="2026-10-15"/>);await act(async()=>{});
        await act(async()=>window.dispatchEvent(new StorageEvent('storage',{key:'unrelated',newValue:'value'})));
        expect(api.get).toHaveBeenCalledOnce();
        await act(async()=>window.dispatchEvent(new StorageEvent('storage',{key:BMS_MANUAL_REFRESH_KEY,newValue:now.toISOString()})));
        expect(api.get).toHaveBeenCalledTimes(2);expect(screen.getByRole('region')).toHaveTextContent('223K+');
        view.unmount();
        await act(async()=>window.dispatchEvent(new StorageEvent('storage',{key:BMS_MANUAL_REFRESH_KEY,newValue:new Date(+now+1).toISOString()})));
        expect(api.get).toHaveBeenCalledTimes(2);
    });
    it('removes the card at India midnight when the film is released',async()=>{
        const start=new Date('2026-10-14T18:29:00Z');vi.setSystemTime(start);
        api.get.mockResolvedValue({status:'available',listings:[{...listing,checkedAt:start.toISOString()}]});
        render(<BookMyShowInterests movieId="1234139" releaseDate="2026-10-15"/>);await act(async()=>{});expect(screen.getByRole('region')).toBeInTheDocument();
        await act(async()=>vi.advanceTimersByTimeAsync(60_001));
        expect(screen.queryByRole('region')).not.toBeInTheDocument();expect(api.get).toHaveBeenCalledOnce();
    });
    it('rejects invalid or expired public payloads and deduplicates event IDs', () => {
        expect(validateInterests({ status: 'available', listings: [listing, listing] }, now).listings).toHaveLength(1);
        for (const changed of [{ sourceUrl: 'https://evil.com' }, { publishedCount: 'NaN' }, { eventId: 'ET00000' }, { checkedAt: 'invalid' }, { checkedAt: '2026-09-30T12:00:00Z' }, { releaseDate: '2026-10-10' }]) {
            expect(validateInterests({ listings: [{ ...listing, ...changed }] }, now)).toEqual({ status: 'unavailable', listings: [] });
        }
    });
});
