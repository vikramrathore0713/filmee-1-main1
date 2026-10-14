import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoxOffice } from '../hooks/useBoxOffice';
import type { BoxOfficeMovie } from '../services/boxOfficeService';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), cached: vi.fn(), save: vi.fn(), visible: true }));
vi.mock('../services/boxOfficeService', () => ({ fetchBoxOffice: mocks.fetch }));
vi.mock('../utils/boxOfficeCache', () => ({ getCachedBoxOffice: mocks.cached, cacheBoxOffice: mocks.save, subscribeBoxOfficeCache:()=>()=>{} }));
vi.mock('../components/RouteVisibility', () => ({ useRouteVisible: () => mocks.visible }));
const film = (id: string) => ({ source: { id, lastSuccessfulFetch: '2026-10-01T10:00:00Z' }, records: [], stale: false } as BoxOfficeMovie);
function deferred() {
    let resolve!: (movies: BoxOfficeMovie[]) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<BoxOfficeMovie[]>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
describe('Box Office opening and foreground recovery', () => {
    beforeEach(() => { vi.clearAllMocks(); mocks.visible = true; mocks.cached.mockReturnValue(null); mocks.fetch.mockImplementation(() => new Promise(() => {})); });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

    it('rechecks delayed published reports after thirty seconds without clearing figures or waiting for the next five-minute poll',async()=>{
        vi.useFakeTimers();const saved={...film('saved'),source:{...film('saved').source,releaseDate:new Date().toISOString().slice(0,10),advanceBookingUrl:'https://www.sacnilk.com/livetracker/Test_Advance-Booking-Live'},stale:true};
        const next=deferred();mocks.fetch.mockResolvedValueOnce([saved]).mockReturnValueOnce(next.promise);
        const {result,unmount}=renderHook(()=>useBoxOffice('Hindi'));
        await act(async()=>{});expect(result.current.movies?.[0].source.id).toBe('saved');
        await act(async()=>vi.advanceTimersByTime(30_000));expect(mocks.fetch).toHaveBeenCalledTimes(2);
        expect(result.current.movies?.[0].source.id).toBe('saved');
        await act(async()=>next.resolve([film('fresh')]));expect(result.current.movies?.[0].source.id).toBe('fresh');
        unmount();await act(async()=>vi.advanceTimersByTime(30_000));expect(mocks.fetch).toHaveBeenCalledTimes(2);
    });

    it('paints cached figures immediately and updates them only after the refresh completes', async () => {
        const request = deferred(); mocks.fetch.mockReturnValue(request.promise); mocks.cached.mockReturnValue([film('saved')]);
        const { result } = renderHook(() => useBoxOffice('Hindi'));
        expect(result.current.movies).toEqual([film('saved')]);
        await act(async () => request.resolve([film('fresh')]));
        expect(result.current.movies).toEqual([film('fresh')]);
        expect(mocks.save).toHaveBeenCalledWith([film('fresh')], 'Hindi', undefined);
    });

    it('paints the shared cache result rather than the older response it superseded',async()=>{
        mocks.fetch.mockResolvedValue([film('old-response')]);mocks.save.mockReturnValueOnce([film('newer-shared')]);
        const {result}=renderHook(()=>useBoxOffice('Hindi'));
        await waitFor(()=>expect(result.current.movies?.[0].source.id).toBe('newer-shared'));
        expect(result.current.refreshing).toBe(false);
    });

    it('recovers a temporary read failure automatically while keeping saved figures and their timestamp', async () => {
        vi.useFakeTimers();mocks.cached.mockReturnValue([film('saved')]); mocks.fetch.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce([film('fresh')]);
        const { result } = renderHook(() => useBoxOffice('Hindi'));
        await act(async()=>{});
        expect(result.current.error).toBe(false);expect(result.current.movies).toEqual([film('saved')]);
        await act(async()=>vi.advanceTimersByTime(400));
        expect(result.current.movies).toEqual([film('fresh')]);expect(mocks.fetch).toHaveBeenCalledTimes(2);
        expect(result.current.movies?.[0].source.id).toBe('fresh');
        expect(result.current.error).toBe(false);
    });

    it('automatically retries a stalled first visit and ignores its late response', async () => {
        vi.useFakeTimers(); const request = deferred(); mocks.fetch.mockReturnValue(request.promise);
        const { result } = renderHook(() => useBoxOffice('Hindi'));
        expect(result.current.movies).toBeNull();
        act(() => vi.advanceTimersByTime(12_000));
        expect(result.current.error).toBe(false);
        expect(mocks.fetch.mock.calls[0][0].aborted).toBe(true);
        await act(async () => request.resolve([film('too-late')]));
        expect(result.current.movies).toBeNull(); expect(mocks.save).not.toHaveBeenCalled();
    });

    it('retries a persistent failure in the background without clearing the saved report',async()=>{
        vi.useFakeTimers();mocks.cached.mockReturnValue([film('saved')]);mocks.fetch.mockRejectedValue(new Error('Offline'));
        const {result,unmount}=renderHook(()=>useBoxOffice('Hindi'));await act(async()=>{});
        await act(async()=>vi.advanceTimersByTime(400));await act(async()=>vi.advanceTimersByTime(1200));
        expect(result.current.error).toBe(true);expect(result.current.movies).toEqual([{...film('saved'),stale:true}]);
        expect(mocks.fetch).toHaveBeenCalledTimes(3);
        mocks.fetch.mockResolvedValue([film('recovered')]);await act(async()=>vi.advanceTimersByTime(30_000));
        expect(result.current.error).toBe(false);expect(result.current.movies?.[0].source.id).toBe('recovered');unmount();
    });

    it('cannot paint or cache an obsolete language response even if the transport ignores cancellation', async () => {
        const hindi = deferred(); const tamil = deferred(); mocks.fetch.mockReturnValueOnce(hindi.promise).mockReturnValueOnce(tamil.promise);
        const { result, rerender } = renderHook(({ language }) => useBoxOffice(language), { initialProps: { language: 'Hindi' } });
        rerender({ language: 'Tamil' }); expect(mocks.fetch.mock.calls[0][0].aborted).toBe(true);
        await act(async () => tamil.resolve([film('tamil')]));
        await act(async () => hindi.resolve([film('hindi')]));
        expect(result.current.movies?.[0].source.id).toBe('tamil');
        expect(mocks.save).toHaveBeenCalledTimes(1);
        expect(mocks.save).toHaveBeenCalledWith([film('tamil')], 'Tamil', undefined);
    });

    it('does not reuse a catalogue as full film detail while its detail request is pending', async () => {
        mocks.cached.mockImplementation((_language, id) => id ? null : [film('summary')]);
        const { result, rerender } = renderHook(({ id }) => useBoxOffice('Hindi', id), { initialProps: { id: undefined as string | undefined } });
        expect(result.current.movies?.[0].source.id).toBe('summary');
        rerender({ id: 'summary' }); expect(result.current.movies).toBeNull();
    });

    it('coalesces foreground events, keeps figures visible, and removes recovery listeners on unmount', async () => {
        vi.useFakeTimers(); mocks.cached.mockReturnValue([film('saved')]);
        const { result, unmount } = renderHook(() => useBoxOffice('Hindi'));
        act(() => { window.dispatchEvent(new Event('pageshow')); window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); vi.advanceTimersByTime(0); });
        expect(mocks.fetch).toHaveBeenCalledTimes(2);
        expect(result.current.movies?.[0].source.id).toBe('saved');
        unmount(); act(() => { window.dispatchEvent(new Event('online')); vi.advanceTimersByTime(0); });
        expect(mocks.fetch).toHaveBeenCalledTimes(2);
        expect(mocks.fetch.mock.calls[1][0].aborted).toBe(true);
    });

    it('pauses hidden retained routes and refreshes their existing figures when reopened', () => {
        mocks.cached.mockReturnValue([film('saved')]); mocks.visible = false;
        const { result, rerender } = renderHook(() => useBoxOffice('Hindi'));
        expect(mocks.fetch).not.toHaveBeenCalled(); mocks.visible = true; rerender();
        expect(mocks.fetch).toHaveBeenCalledTimes(1); expect(result.current.movies?.[0].source.id).toBe('saved');
        mocks.visible = false; rerender(); expect(mocks.fetch.mock.calls[0][0].aborted).toBe(true);
    });

    it('rechecks visible advance reports every five minutes, pauses in the background and stops on unmount', async () => {
        vi.useFakeTimers();const advance={...film('advance'),source:{...film('advance').source,advanceOnly:true,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Jailer_2_2025_Advance-Booking-Live'}};
        mocks.fetch.mockResolvedValue([advance]);const {result,unmount}=renderHook(()=>useBoxOffice('Tamil'));
        await act(async()=>{});expect(result.current.movies).toEqual([advance]);
        await act(async()=>vi.advanceTimersByTime(5*60_000));expect(mocks.fetch).toHaveBeenCalledTimes(2);
        const hidden=vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden');
        await act(async()=>vi.advanceTimersByTime(5*60_000));expect(mocks.fetch).toHaveBeenCalledTimes(2);
        hidden.mockReturnValue('visible');await act(async()=>vi.advanceTimersByTime(5*60_000));expect(mocks.fetch).toHaveBeenCalledTimes(3);
        unmount();await act(async()=>vi.advanceTimersByTime(5*60_000));expect(mocks.fetch).toHaveBeenCalledTimes(3);
    });

    it('rechecks released-film collections without needing to open a detail page', async () => {
        vi.useFakeTimers();const released={...film('released'),source:{...film('released').source,advanceOnly:false,releaseDate:'2026-01-01',advanceBookingUrl:'https://www.sacnilk.com/livetracker/Jailer_2_2025_Advance-Booking-Live'}};mocks.fetch.mockResolvedValue([released]);const {unmount}=renderHook(()=>useBoxOffice('Hindi'));
        await act(async()=>{});await act(async()=>vi.advanceTimersByTimeAsync(15*60_000));expect(mocks.fetch).toHaveBeenCalledTimes(4);unmount();
    });
});
