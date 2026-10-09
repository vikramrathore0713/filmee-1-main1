import { afterEach, describe, expect, it, vi } from 'vitest';
import { subscribeWithFeedRecovery } from '../utils/feedSubscription';

afterEach(() => vi.useRealTimers());
describe('live feed recovery', () => {
    it('recovers a transient failure, closes the old source and rejects its late callbacks', () => {
        vi.useFakeTimers();
        const connections: { next:(rows:string[])=>void; fail:(error:Error)=>void; stop:ReturnType<typeof vi.fn> }[]=[];
        const publish=vi.fn(), fail=vi.fn();
        const stop=subscribeWithFeedRecovery<string[]>((next,fail)=>{
            const connection={next,fail,stop:vi.fn()};connections.push(connection);return connection.stop;
        },publish,fail);
        connections[0].fail(Object.assign(new Error('Unavailable'),{code:'unavailable'}));
        expect(connections[0].stop).toHaveBeenCalledOnce();
        expect(fail).not.toHaveBeenCalled();
        vi.advanceTimersByTime(300);
        connections[0].next(['stale']); connections[1].next(['fresh']);
        expect(publish.mock.calls).toEqual([[['fresh']]]);
        vi.advanceTimersByTime(20_000); expect(connections).toHaveLength(2);
        stop(); expect(connections[1].stop).toHaveBeenCalledOnce();
    });
    it('restarts a stalled snapshot and bounds retries instead of hanging or looping', () => {
        vi.useFakeTimers();
        const subscribe=vi.fn(()=>vi.fn()), fail=vi.fn();
        const stop=subscribeWithFeedRecovery(subscribe,vi.fn(),fail,{initialTimeout:100,retryDelays:[10,20]});
        vi.advanceTimersByTime(330);
        expect(subscribe).toHaveBeenCalledTimes(3);expect(fail).toHaveBeenCalledOnce();
        expect(subscribe.mock.results.slice(0,2).every(result=>result.value.mock.calls.length===1)).toBe(true);
        stop();expect(subscribe.mock.results.every(result=>result.value.mock.calls.length===1)).toBe(true);
    });
    it('keeps the watchdog for partial hydration while showing useful posts', () => {
        vi.useFakeTimers();
        const publish=vi.fn(),fail=vi.fn();
        const subscribe=vi.fn((next:(value:{hydrating:boolean})=>void)=>{next({hydrating:true});return vi.fn()});
        const stop=subscribeWithFeedRecovery(subscribe,publish,fail,{initialTimeout:100,retryDelays:[10],isReady:value=>!value.hydrating});
        expect(publish).toHaveBeenCalledOnce();
        vi.advanceTimersByTime(110);expect(subscribe).toHaveBeenCalledTimes(2);
        stop();vi.advanceTimersByTime(1000);expect(fail).not.toHaveBeenCalled();
    });
    it('reports permanent errors immediately without hammering denied queries', () => {
        vi.useFakeTimers();const stopSource=vi.fn(),fail=vi.fn();
        const subscribe=vi.fn((_next,fail)=>{fail(Object.assign(new Error('Denied'),{code:'permission-denied'}));return stopSource});
        const stop=subscribeWithFeedRecovery(subscribe,vi.fn(),fail);
        expect(fail).toHaveBeenCalledOnce();expect(stopSource).not.toHaveBeenCalled();
        vi.advanceTimersByTime(60_000);expect(subscribe).toHaveBeenCalledOnce();stop();expect(stopSource).toHaveBeenCalledOnce();
    });
    it('accepts a late successful snapshot after the final timeout without manual Retry', () => {
        vi.useFakeTimers();const publish=vi.fn(),fail=vi.fn();let deliver!:(rows:string[])=>void;
        const stop=subscribeWithFeedRecovery<string[]>((next)=>{deliver=next;return vi.fn()},publish,fail,{initialTimeout:100,retryDelays:[]});
        vi.advanceTimersByTime(100);expect(fail).toHaveBeenCalledOnce();
        deliver(['late healthy posts']);expect(publish).toHaveBeenCalledExactlyOnceWith(['late healthy posts']);
        stop();deliver(['after cleanup']);expect(publish).toHaveBeenCalledOnce();
    });
    it('cancels reconnects when the route or account goes away', () => {
        vi.useFakeTimers();const fail=vi.fn();
        const subscribe=vi.fn((_next,fail)=>{fail(new Error('Temporary'));return vi.fn()});
        const stop=subscribeWithFeedRecovery(subscribe,vi.fn(),fail);
        stop();vi.advanceTimersByTime(60_000);
        expect(subscribe).toHaveBeenCalledOnce();expect(fail).not.toHaveBeenCalled();
    });
});
