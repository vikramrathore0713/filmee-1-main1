# Temporary iPhone navigation lifecycle experiment

This build instruments navigation; it does not establish the cause of the physical iPhone edge-swipe failure. No new routing, scroll restoration, touch, animation or service-worker behavior changes are included. The single behavioral experiment is blocking the PWA library's automatic page reload callback in `preview/home-vertical-swipe` preview builds. Main remains unchanged.

## Open and copy the panel

1. Open `https://filmee-1-main1-git-preview-home-vertical-swipe-harry-team3.vercel.app/?navDebug=1&scrollDebug=0` on iPhone. Sign in normally if needed.
2. Tap **NAV DEBUG** above the bottom navigation on the right. The diagnostic build should say **PWA AUTO RELOAD DISABLED (diagnostic build)**. If this message is absent, the old application bundle is still running; manually refresh once before starting the test.
3. Tap **CLEAR TRACE** once before the comparison. This clears diagnostics only and keeps the current BOOT_ID.
4. Scroll down Home, open a review, optionally tap **Mark app Back**, close the panel with **NAV DEBUG**, then press FILMEE's normal Back button. Open the panel again and tap **Capture after**, then **COPY TRACE**. Paste it back with the label “FILMEE Back.”
5. Open the same review, optionally tap **Mark edge Back**, close the panel, then perform the physical right-edge swipe. Reopen the panel, tap **Capture after**, then **COPY TRACE**. Paste it back with the label “iPhone edge Back.” Do not clear between these two tests.
6. Repeat the edge swipe several times after a fresh launch. For installed-mode comparison, install/open this same preview origin; the production PWA uses a different build and origin.

**COPY TRACE** copies plain text JSON containing the current snapshot, comparison markers and the latest 100 chronological events from localStorage. They survive document reloads and app relaunches on the same origin. **Download** is a fallback. **Stop** hides the instrumentation; it does not re-enable the blocked automatic reload in this build. `?navDebug=0` disables the panel. `?navDebug=1` re-enables it. `scrollDebug=0` keeps the older, heavier scroll instrumentation disabled during the lifecycle baseline.

## What is recorded

The entry point creates one boot ID outside React, once per JavaScript initialization. The panel is outside React's root, so route or error-boundary remounts cannot destroy it. Each event records time, boot ID/time/build, href/pathname, history length and sanitized state, window/document/review scroll position, visibility, performance navigation type and service-worker controller. Reading the snapshot does not scroll or navigate.

Events include `APP_BOOT`, `LOAD`, `PAGESHOW`, `PAGEHIDE`, `POPSTATE`, `VISIBILITYCHANGE`, `SW_CONTROLLERCHANGE`, registration/update/worker-state events, React route commits and application Back requests. Page-transition events record `persisted`. The PWA callback records `PWA_AUTO_RELOAD_REQUEST` and **`PWA_RELOAD_ATTEMPT_BLOCKED`**, warns in the console, and returns without calling `location.reload()`. Known remaining app-owned reload calls record `LOCATION_RELOAD` with their source.

The **beforeunload probe is OFF by default**. Adding that listener can itself alter BFCache eligibility. The baseline intentionally avoids it, and the earlier scroll diagnostic's beforeunload listener was removed. For a separate explicitly probed comparison, tap **Probe OFF** to turn it on; it records `BEFOREUNLOAD`, never cancels navigation, and removes itself on pagehide or Stop. A new document always starts with the probe OFF. Zero beforeunload events with the probe OFF means unobserved, not proof that the browser did not unload.

Review body text and credentials are omitted from history-state exports; route keys, indexes and background locations remain. Private/quota-restricted storage failures never block normal app navigation. The journal and metadata are local to this origin and are not sent to any backend.

## Exact PWA code path

FILMEE uses `useRegisterSW` from `virtual:pwa-register/react` in `components/PwaProvider.tsx`. Its prompt-mode implementation is generated from `node_modules/vite-plugin-pwa/dist/client/build/react.js`: after a waiting-update prompt, its Workbox `controlling` listener calls `onNeedReload()` when `event.isUpdate` is true, or calls `window.location.reload()` when no callback is supplied. Supplying the supported callback intercepts that exact default reload path without patching dependencies or disabling registration, update checks, `clientsClaim`, precaching, offline navigation or worker activation.

The suppression flag is compiled true only when `VERCEL_ENV=preview` and `VERCEL_GIT_COMMIT_REF=preview/home-vertical-swipe`. Other builds retain the library's original reload behavior. Turning on diagnostics by URL on a normal build does not block its reloads. In the diagnostic build even a user-requested worker update reaches the same intercepted callback; manually refresh if intentionally applying an update. No permanent update-flow redesign has been made.

## Interpret the physical trace

- Same boot ID across Back means the same JavaScript application survived. A refresh-like appearance alone does not establish a document reload.
- A genuinely new boot after the marker with navigation type `reload` means a document reload. A preceding blocked PWA attempt cannot have initiated it through the intercepted callback.
- A genuinely new boot after the marker with type `back_forward` means the browser reconstructed a history document. Investigate document lifecycle/BFCache next.
- `PAGESHOW` with `persisted: true` is actual BFCache restoration. A boot ID different from the outgoing page can belong to an older cached document; check its boot time before claiming a new initialization.
- Performance navigation type describes document initialization and remains unchanged during same-document SPA navigation. A normal `navigate(-1)` can produce `POPSTATE` with navigation type still `navigate` and no pageshow/pagehide.
- A blocked-attempt record proves the PWA reload callback was reached. The issue stopping once does not by itself prove that callback caused the original intermittent failure; compare repeated trials and attempted-reload timing.
- `history.scrollRestoration` is recorded, not changed. FILMEE already sets it to `manual` and uses app-owned restoration in `RouteScrollRestoration` and the retained review stack.

Both the normal review Back button and application swipe completion request `navigate(-1)` through `ReviewRouteStack`; a native browser Back can deliver `POPSTATE` without an `APP_BACK_REQUEST`. No physical iOS Back interception was added.

## Local validation and limits

Tests verify entry-point boot identity, a bounded persistent journal, lifecycle context, optional probe cleanup, clipboard/clear behavior, callback wiring and preview-only reload suppression. Complete-app mobile Chromium tests compare the actual FILMEE Back button with actual browser history traversal and verify that a real browser-initiated reload changes the boot ID while retaining earlier events. Direct callback invocation verifies suppression, not whether an iPhone service worker actually initiated a reload.

There is no physical iPhone access in this environment. The iPhone navigation type, boot survival, pageshow/pagehide persisted values, PWA participation and root cause remain unconfirmed until the copied device trace is supplied.
