import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useSavedProfilePhoto } from '../hooks/useSavedProfilePhoto';

const created = vi.fn();
const revoked = vi.fn();
let images: Array<{ onload: (() => void) | null; src: string }>;
beforeEach(() => {
    images = []; created.mockReset().mockImplementation(() => `blob:crop-${created.mock.calls.length}`); revoked.mockReset();
    class PreviewURL extends URL {
        static createObjectURL = created;
        static revokeObjectURL = revoked;
    }
    vi.stubGlobal('URL', PreviewURL);
    vi.stubGlobal('Image', class {
        onload: (() => void) | null = null;
        src = '';
        constructor() { images.push(this); }
    });
});
afterEach(() => vi.unstubAllGlobals());

it('shows the acknowledged local crop until the hosted photo finishes loading', async () => {
    const { result, unmount } = renderHook(() => useSavedProfilePhoto('member', '/hosted'));
    act(() => result.current.showSavedPhoto('member', '/hosted', new Blob(['crop'])));
    await waitFor(() => expect(result.current.avatarSrc).toMatch(/^blob:crop/));
    expect(images[0].src).toBe('/hosted');
    act(() => images[0].onload?.());
    expect(result.current.avatarSrc).toBe('/hosted');
    expect(revoked).toHaveBeenCalledOnce();
    unmount();
});

it('keeps the crop usable when the hosted image is unavailable and revokes it on unmount', async () => {
    const { result, unmount } = renderHook(() => useSavedProfilePhoto('member', '/slow'));
    act(() => result.current.showSavedPhoto('member', '/slow', new Blob(['crop'])));
    await waitFor(() => expect(result.current.avatarSrc).toMatch(/^blob:crop/));
    // No onload: a network error must not replace the saved crop with a fallback.
    const src = result.current.avatarSrc;
    unmount();
    expect(revoked).toHaveBeenCalledWith(src);
    expect(images[0].onload).toBeNull();
});

it('never shows another profile’s temporary photo when a route changes', async () => {
    const { result, rerender } = renderHook(({ id, url }) => useSavedProfilePhoto(id, url), {
        initialProps: { id: 'member', url: '/hosted' },
    });
    act(() => result.current.showSavedPhoto('member', '/hosted', new Blob(['crop'])));
    await waitFor(() => expect(result.current.avatarSrc).toMatch(/^blob:crop/));
    rerender({ id: 'other', url: '/other-photo' });
    expect(result.current.avatarSrc).toBe('/other-photo');
    expect(revoked).toHaveBeenCalledOnce();
});

it('creates a fresh, valid object URL in StrictMode and releases every crop', async () => {
    const { result, unmount } = renderHook(() => useSavedProfilePhoto('member', '/hosted'), {
        wrapper: ({ children }) => <React.StrictMode>{children}</React.StrictMode>,
    });
    act(() => result.current.showSavedPhoto('member', '/hosted', new Blob(['crop'])));
    await waitFor(() => expect(result.current.avatarSrc).toMatch(/^blob:crop/));
    expect(revoked.mock.calls.flat()).not.toContain(result.current.avatarSrc);
    act(() => result.current.showSavedPhoto('member', '/hosted', new Blob(['replacement'])));
    await waitFor(() => expect(created).toHaveBeenCalledTimes(2));
    unmount();
    expect(revoked).toHaveBeenCalledTimes(created.mock.calls.length);
});
