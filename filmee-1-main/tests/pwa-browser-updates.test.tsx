import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PwaProvider } from '../components/PwaProvider';
import { canApplyBrowserUpdate } from '../utils/pwaUpdate';

const { update, authState } = vi.hoisted(() => ({ update: vi.fn(async () => undefined), authState:{user:null,loading:false} }));
vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: () => ({ needRefresh: useState(true), updateServiceWorker:update }) }));
vi.mock('../components/AuthProvider', () => ({ useAuth: () => authState }));

beforeEach(() => {
    update.mockClear();
    authState.loading=false;
    Object.defineProperty(navigator,'standalone',{configurable:true,value:false});
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});
});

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
