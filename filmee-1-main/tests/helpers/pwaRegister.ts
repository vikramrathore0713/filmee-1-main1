import { useState } from 'react';

// Vite generates this virtual module in the app build. Unit tests exercise
// install-help UI without registering an actual service worker in jsdom.
export function useRegisterSW() {
    return {
        offlineReady: useState(false),
        needRefresh: useState(false),
        updateServiceWorker: async () => undefined,
    };
}
