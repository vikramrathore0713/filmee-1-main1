import React, { useEffect, useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PwaProvider } from '../components/PwaProvider';
import { canApplyBrowserUpdate } from '../utils/pwaUpdate';

const { update, reload, authState, worker } = vi.hoisted(() => ({ update: vi.fn(async () => undefined), reload:vi.fn(), authState:{user:null,loading:false}, worker:{registration:null as ServiceWorkerRegistration|null,complete:undefined as (()=>void)|undefined} }));
vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: (options:any) => {
    worker.complete=options.onNeedReload;
    useEffect(()=>{if(worker.registration)options.onRegisteredSW('/sw.js',worker.registration);},[]);
    return { needRefresh: useState(true), updateServiceWorker:update };
} }));
vi.mock('../utils/pwaUpdate',async importOriginal=>({...await importOriginal<typeof import('../utils/pwaUpdate')>(),reloadPwaPage:reload}));
vi.mock('../components/AuthProvider', () => ({ useAuth: () => authState }));

beforeEach(() => {
    update.mockReset().mockResolvedValue(undefined);reload.mockClear();worker.registration=null;worker.complete=undefined;
    Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:undefined});
    authState.loading=false;
    Object.defineProperty(navigator,'standalone',{configurable:true,value:false});
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});
});

afterEach(()=>vi.useRealTimers());

describe('safe browser deployment updates', () => {
    it('activates a waiting browser update automatically and only once', async () => {
        const {rerender}=render(<PwaProvider><main>Browsing films</main></PwaProvider>);
        await waitFor(()=>expect(update).toHaveBeenCalledExactlyOnceWith(true));
        rerender(<PwaProvider><main>Browsing reviews</main></PwaProvider>);
        fireEvent(window,new Event('online'));
        await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20))});
        expect(update).toHaveBeenCalledOnce();
    });
    it('keeps the installed PWA manual Reload prompt', async () => {
        Object.defineProperty(navigator,'standalone',{configurable:true,value:true});
        render(<PwaProvider><main>Installed app</main></PwaProvider>);
        await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20))});
        expect(update).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        expect(update).toHaveBeenCalledExactlyOnceWith(true);
    });
    it('waits until unsaved text and active submission are gone', async () => {
        const {rerender}=render(<PwaProvider><form aria-busy="true"><textarea defaultValue="Keep this draft" /></form></PwaProvider>);
        await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20))});
        expect(update).not.toHaveBeenCalled();
        rerender(<PwaProvider><main>Submission finished</main></PwaProvider>);
        await waitFor(()=>expect(update).toHaveBeenCalledExactlyOnceWith(true));
    });
    it('protects sign-in entries, focused fields and attached files', () => {
        const {unmount}=render(<form><input type="password" defaultValue="typed-password" /></form>);
        expect(canApplyBrowserUpdate()).toBe(false);unmount();
        const input=document.createElement('input');document.body.append(input);input.focus();
        expect(canApplyBrowserUpdate()).toBe(false);input.blur();input.remove();
        const fileInput=document.createElement('input');fileInput.type='file';
        Object.defineProperty(fileInput,'files',{value:[new File(['image'],'poster.jpg')]});document.body.append(fileInput);
        expect(canApplyBrowserUpdate()).toBe(false);fileInput.remove();
    });

    it.each(['hidden', 'inert', 'aria-hidden', 'css'])('applies browser updates when cached auth fields are %s', async mode => {
        const props = mode === 'hidden' ? { hidden: true } : mode === 'inert' ? { inert: true }
            : mode === 'aria-hidden' ? { 'aria-hidden': true } : { style: { display: 'none' } };
        render(<PwaProvider><section {...props}><form>
            <input defaultValue="cached@example.test" /><input type="password" defaultValue="cached-password" />
        </form></section><main>Browsing films</main></PwaProvider>);
        await waitFor(() => expect(update).toHaveBeenCalledExactlyOnceWith(true));
    });
    it('rechecks cached form visibility after leaving a filled auth screen', async () => {
        const { rerender } = render(<PwaProvider><section><form><input defaultValue="cached@example.test" /></form></section></PwaProvider>);
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
        expect(update).not.toHaveBeenCalled();
        rerender(<PwaProvider><section hidden><form><input defaultValue="cached@example.test" /></form></section><main>Browsing films</main></PwaProvider>);
        await waitFor(() => expect(update).toHaveBeenCalledExactlyOnceWith(true));
    });
    it('continues protecting unsaved reviews and attached files on hidden screens', () => {
        const view = render(<section hidden data-review-composer-mode="page"><textarea defaultValue="Keep this review" /></section>);
        expect(canApplyBrowserUpdate()).toBe(false); view.unmount();
        const input = document.createElement('input'); input.type = 'file'; input.hidden = true;
        Object.defineProperty(input, 'files', { value: [new File(['image'], 'photo.jpg')] }); document.body.append(input);
        expect(canApplyBrowserUpdate()).toBe(false); input.remove();
    });
    it('defers automatic refresh throughout a composer session, including a blank chooser', async () => {
        const {rerender}=render(<PwaProvider><div className="conversation-composer-surface">Create</div></PwaProvider>);
        await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20))});
        expect(update).not.toHaveBeenCalled();
        rerender(<PwaProvider><main>Composer closed</main></PwaProvider>);
        await waitFor(()=>expect(update).toHaveBeenCalledExactlyOnceWith(true));
    });
    it('leaves a suspended browser alone until it returns to the foreground', async () => {
        Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
        render(<PwaProvider><main>Background tab</main></PwaProvider>);
        await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20))});
        expect(update).not.toHaveBeenCalled();
        Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});
        fireEvent(document,new Event('visibilitychange'));
        await waitFor(()=>expect(update).toHaveBeenCalledExactlyOnceWith(true));
    });
    it('holds browser activation while auth is pending and resumes once resolved',async()=>{
        authState.loading=true;
        const {rerender}=render(<PwaProvider><main>Checking session</main></PwaProvider>);
        await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20))});
        expect(update).not.toHaveBeenCalled();
        authState.loading=false;rerender(<PwaProvider><main>Resolved session</main></PwaProvider>);
        await waitFor(()=>expect(update).toHaveBeenCalledExactlyOnceWith(true));
    });
    it('preserves installed PWA manual updates after session resolution',async()=>{
        Object.defineProperty(navigator,'standalone',{configurable:true,value:true});authState.loading=true;
        const {rerender}=render(<PwaProvider><main>Checking session</main></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        expect(update).not.toHaveBeenCalled();
        authState.loading=false;rerender(<PwaProvider><main>Resolved session</main></PwaProvider>);
        await waitFor(()=>expect(screen.getByRole('button',{name:'Reload',exact:true})).toBeEnabled());
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        expect(update).toHaveBeenCalledExactlyOnceWith(true);
    });

});


describe('PWA update activation recovery',()=>{
    beforeEach(()=>Object.defineProperty(navigator,'standalone',{configurable:true,value:true}));
    it('clears the banner and reloads exactly once when activation completes',()=>{
        render(<PwaProvider><main>Browsing</main></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        expect(screen.getByRole('button',{name:'Updating…'})).toBeDisabled();
        act(()=>{worker.complete?.();worker.complete?.();});
        expect(screen.queryByRole('status',{name:'App update'})).not.toBeInTheDocument();expect(reload).toHaveBeenCalledOnce();
    });
    it('does not mistake a resolved skip-waiting request for completed activation',async()=>{
        render(<PwaProvider><main>Browsing</main></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        await act(async()=>{});
        expect(screen.getByRole('button',{name:'Updating…'})).toBeDisabled();expect(reload).not.toHaveBeenCalled();
        expect(update).toHaveBeenCalledOnce();
    });
    it('allows retry after activation rejects',async()=>{
        update.mockRejectedValueOnce(new Error('activation failed'));
        render(<PwaProvider><main>Browsing</main></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        await waitFor(()=>expect(screen.getByText(/couldn’t finish/)).toBeVisible());
        expect(screen.getByRole('button',{name:'Reload',exact:true})).toBeEnabled();
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        act(()=>worker.complete?.());expect(reload).toHaveBeenCalledOnce();expect(update).toHaveBeenCalledTimes(2);
    });
    it('unlocks retry after an eight-second stall without hiding an unapplied update',async()=>{
        vi.useFakeTimers();render(<PwaProvider><main>Browsing</main></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        await act(async()=>vi.advanceTimersByTimeAsync(8000));
        expect(screen.getByText(/couldn’t finish/)).toBeVisible();expect(screen.getByRole('button',{name:'Reload',exact:true})).toBeEnabled();expect(reload).not.toHaveBeenCalled();
    });
    it('finishes through controllerchange even without the SDK callback',()=>{
        const serviceWorker=new EventTarget();Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:serviceWorker});
        render(<PwaProvider><main>Browsing</main></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        act(()=>serviceWorker.dispatchEvent(new Event('controllerchange')));
        expect(reload).toHaveBeenCalledOnce();expect(screen.queryByRole('status',{name:'App update'})).not.toBeInTheDocument();
    });
    it('reloads a stale prompt whose worker is already active without waiting forever',()=>{
        const active={state:'activated'};worker.registration={active,waiting:null,installing:null,update:vi.fn(async()=>{})} as unknown as ServiceWorkerRegistration;
        const serviceWorker=Object.assign(new EventTarget(),{controller:active});Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:serviceWorker});
        render(<PwaProvider><main>Browsing</main></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        expect(reload).toHaveBeenCalledOnce();expect(update).not.toHaveBeenCalled();expect(screen.queryByRole('status',{name:'App update'})).not.toBeInTheDocument();
    });
    it('unblocks after a busy read-only screen is cached without closing the app',async()=>{
        vi.useFakeTimers();const {rerender}=render(<PwaProvider><section aria-busy="true">Loading</section></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));expect(screen.getByRole('button',{name:'Reload',exact:true})).toBeDisabled();
        rerender(<PwaProvider><section hidden aria-busy="true">Loading</section><main>Other screen</main></PwaProvider>);
        await act(async()=>vi.advanceTimersByTimeAsync(750));expect(screen.getByRole('button',{name:'Reload',exact:true})).toBeEnabled();
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));expect(update).toHaveBeenCalledOnce();
    });
    it('does not discard a draft started while activation was pending',()=>{
        const {rerender}=render(<PwaProvider><main>Browsing</main></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));
        rerender(<PwaProvider><section data-review-composer-mode="page"><textarea defaultValue="Keep this review"/></section></PwaProvider>);
        act(()=>worker.complete?.());expect(reload).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'Reload',exact:true})).toBeDisabled();expect(screen.getByDisplayValue('Keep this review')).toBeInTheDocument();
    });
    it('ignores an old rejected request after the user starts a retry',async()=>{
        vi.useFakeTimers();let rejectOld!:(error:Error)=>void;
        update.mockImplementationOnce(()=>new Promise<void>((_,reject)=>{rejectOld=reject;}));
        render(<PwaProvider><main>Browsing</main></PwaProvider>);
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));await act(async()=>vi.advanceTimersByTimeAsync(8000));
        fireEvent.click(screen.getByRole('button',{name:'Reload',exact:true}));await act(async()=>rejectOld(new Error('late failure')));
        expect(screen.getByRole('button',{name:'Updating…'})).toBeDisabled();act(()=>worker.complete?.());expect(reload).toHaveBeenCalledOnce();
    });
    it('rechecks newly typed sign-in entries before completing an automatic browser update',async()=>{
        Object.defineProperty(navigator,'standalone',{configurable:true,value:false});
        const {rerender}=render(<PwaProvider><main>Browsing</main></PwaProvider>);await waitFor(()=>expect(update).toHaveBeenCalledOnce());
        rerender(<PwaProvider><form><input type="password" defaultValue="unsaved-password"/></form></PwaProvider>);
        act(()=>worker.complete?.());expect(reload).not.toHaveBeenCalled();expect(screen.getByDisplayValue('unsaved-password')).toBeInTheDocument();
    });
    it('finishes automatic activation after a late form entry is hidden', async () => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: false });
        const { rerender } = render(<PwaProvider><main>Browsing</main></PwaProvider>);
        await waitFor(() => expect(update).toHaveBeenCalledOnce());
        rerender(<PwaProvider><section><form><input defaultValue="late@example.test" /></form></section></PwaProvider>);
        act(() => worker.complete?.()); expect(reload).not.toHaveBeenCalled();
        rerender(<PwaProvider><section hidden><form><input defaultValue="late@example.test" /></form></section><main>Browsing again</main></PwaProvider>);
        await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
        act(() => worker.complete?.()); expect(reload).toHaveBeenCalledOnce();
    });

});
