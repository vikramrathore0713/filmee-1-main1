# Temporary iPhone navigation lifecycle experiment

This build instruments navigation; it does not establish the cause of the physical iPhone edge-swipe failure. No new routing, scroll restoration, touch, animation or service-worker behavior changes are included. The initial build blocked the PWA library's automatic page reload callback. The supplied iPhone trace reproduced the document replacements without ever reaching that callback, so the current build restores the normal update reload behavior while retaining diagnostics. Main remains unchanged.

## Open and copy the panel

1. Open `https://filmee-1-main1-git-preview-home-vertical-swipe-harry-team3.vercel.app/?navDebug=1&scrollDebug=0` on iPhone. Sign in normally if needed.
2. Tap **NAV DEBUG** above the bottom navigation on the right. The current build says **PWA AUTO RELOAD unchanged**. The original blocked experiment remains accessible at its immutable deployment; use the branch preview link above to collect the next trace. Manually refresh once if the displayed BUILD still reads `3980bba0aafa`.
3. Tap **CLEAR TRACE** once before the comparison. This clears diagnostics only and keeps the current BOOT_ID.
4. Scroll down Home, open a review, tap **Mark app Back**, close the panel with **NAV DEBUG**, then press FILMEE's normal Back button. Open the panel again and tap **Capture after**, then **COPY TRACE**. Paste it back with the label “FILMEE Back.”
5. Open the same review, tap **Mark edge Back**, close the panel, then perform the physical right-edge swipe. Reopen the panel, tap **Capture after**, then **COPY TRACE**. Paste it back with the label “iPhone edge Back.” Do not clear between these two tests.
6. Repeat the edge swipe several times after a fresh launch. For installed-mode comparison, install/open this same preview origin; the production PWA uses a different build and origin.

**COPY TRACE** copies plain text JSON containing the current snapshot, comparison markers and the latest 100 chronological events from localStorage. They survive document reloads and app relaunches on the same origin. **Download** is a fallback. **Stop** hides the instrumentation; it restores the diagnostic History method forwarding wrappers to their original methods. `?navDebug=0` disables the panel. `?navDebug=1` re-enables it. `scrollDebug=0` keeps the older, heavier scroll instrumentation disabled during the lifecycle baseline.

## What is recorded

The entry point creates one boot ID outside React, once per JavaScript initialization. The panel is outside React's root, so route or error-boundary remounts cannot destroy it. Each event records time, boot ID/time/build, href/pathname, history length and sanitized state, window/document/review scroll position, visibility, performance navigation type and service-worker controller. Reading the snapshot does not scroll or navigate.

Events include `APP_BOOT`, `LOAD`, `PAGESHOW`, `PAGEHIDE`, `POPSTATE`, `VISIBILITYCHANGE`, `SW_CONTROLLERCHANGE`, registration/update/worker-state events, React route commits and application Back requests. Page-transition events record `persisted`. The PWA callback now records `PWA_AUTO_RELOAD_REQUEST` and `LOCATION_RELOAD` before preserving the original `location.reload()` behavior. The earlier isolated blocking experiment records **`PWA_RELOAD_ATTEMPT_BLOCKED`**. Other known app-owned reload calls also record `LOCATION_RELOAD` with their source.

The **beforeunload probe is OFF by default**. Adding that listener can itself alter BFCache eligibility. The baseline intentionally avoids it, and the earlier scroll diagnostic's beforeunload listener was removed. For a separate explicitly probed comparison, tap **Probe OFF** to turn it on; it records `BEFOREUNLOAD`, never cancels navigation, and removes itself on pagehide or Stop. A new document always starts with the probe OFF. Zero beforeunload events with the probe OFF means unobserved, not proof that the browser did not unload.

Review body text and credentials are omitted from history-state exports; route keys, indexes and background locations remain. Private/quota-restricted storage failures never block normal app navigation. The journal and metadata are local to this origin and are not sent to any backend.

## Exact PWA code path

FILMEE uses `useRegisterSW` from `virtual:pwa-register/react` in `components/PwaProvider.tsx`. Its prompt-mode implementation is generated from `node_modules/vite-plugin-pwa/dist/client/build/react.js`: after a waiting-update prompt, its Workbox `controlling` listener calls `onNeedReload()` when `event.isUpdate` is true, or calls `window.location.reload()` when no callback is supplied. Supplying the supported callback intercepts that exact default reload path without patching dependencies or disabling registration, update checks, `clientsClaim`, precaching, offline navigation or worker activation.

The suppression flag is now OFF by default, including this preview. It is compiled true only when `VERCEL_ENV=preview`, `VERCEL_GIT_COMMIT_REF=preview/home-vertical-swipe` and the explicit historical experiment flag `FILMEE_DIAGNOSTIC_BLOCK_PWA_RELOAD=1` are all set. Other builds retain the library's original reload behavior. Turning on diagnostics by URL on a normal build does not block its reloads. When explicitly building the historical blocking experiment, even a user-requested worker update reaches the same intercepted callback; manually refresh if intentionally applying an update. No permanent update-flow redesign has been made.

## Interpret the physical trace

- Same boot ID across Back means the same JavaScript application survived. A refresh-like appearance alone does not establish a document reload.
- A genuinely new boot after the marker with navigation type `reload` means a document reload. A preceding blocked PWA attempt cannot have initiated it through the intercepted callback.
- A genuinely new boot after the marker with type `back_forward` means the browser reconstructed a history document. Investigate document lifecycle/BFCache next.
- `PAGESHOW` with `persisted: true` is actual BFCache restoration. A boot ID different from the outgoing page can belong to an older cached document; check its boot time before claiming a new initialization.
- Performance navigation type describes document initialization and remains unchanged during same-document SPA navigation. A normal `navigate(-1)` can produce `POPSTATE` with navigation type still `navigate` and no pageshow/pagehide.
- A blocked-attempt record proves the PWA reload callback was reached. The issue stopping once does not by itself prove that callback caused the original intermittent failure; compare repeated trials and attempted-reload timing.
- `history.scrollRestoration` is recorded, not changed. FILMEE already sets it to `manual` and uses app-owned restoration in `RouteScrollRestoration` and the retained review stack.

Both the normal review Back button and application swipe completion request `navigate(-1)` through `ReviewRouteStack`; a native browser Back can deliver `POPSTATE` without an `APP_BACK_REQUEST`. No physical iOS Back interception was added. Additional records label committed app swipes (`REVIEW_SWIPE_COMMIT`), confirmed Back-control/link clicks (`NAVIGATION_CLICK`), and actual JavaScript History method requests (`HISTORY_CALL`, including arguments and stack). The wrappers preserve arguments, receiver, return values and thrown errors, and restore original methods on Stop. Read-only methods are skipped safely. Where the browser supports the Navigation API, passive `BROWSER_NAVIGATE` events record navigation type, destination URL/same-document identity and user initiation; no intercept or preventDefault is called. Unsupported browsers record `BROWSER_NAVIGATION_API_UNAVAILABLE`. Boot snapshots also include user agent, time origin, referrer and top-level frame status. Error and form-submit logs identify other possible document-navigation sources.

## Local validation and limits

Tests verify entry-point boot identity, a bounded persistent journal, lifecycle context, optional probe cleanup, clipboard/clear behavior, callback wiring, History call forwarding/exception preservation, and non-intercepting Navigation API observation. Complete-app mobile Chromium tests compare the actual FILMEE Back button with actual browser history traversal, identify a committed app swipe with one history.go(-1), and verify the restored PWA callback records LOCATION_RELOAD before genuinely reloading. The earlier isolated experiment remains tested in units. These checks do not reproduce the physical iPhone gesture or establish its document-navigation initiator.

There is no physical iPhone access in this environment. The supplied device trace now establishes document replacement and failure to use BFCache in the captured returns. Its exact initiator remains unconfirmed; the next comparison must label normal Back and edge Back separately.

## Supplied iPhone trace: confirmed findings

Build `3980bba0aafa` reproduced six new JavaScript initializations after review Back returns while PWA reload blocking was active. The journal begins with TRACE_CLEARED and covers the reported sequence: no `PWA_AUTO_RELOAD_REQUEST`, `PWA_RELOAD_ATTEMPT_BLOCKED`, `LOCATION_RELOAD` or `SW_CONTROLLERCHANGE` occurs. Registrations have no waiting or installing worker. Worker participation in delivering cached HTML (`workerStart > 0`) is not evidence that a worker initiated the navigation. The blocked callback is ruled out for these captured failures; service-worker/BFCache interactions generally are not ruled out.

The final return records:

- `1791198636392`: APP_BACK_REQUEST on review, old boot `1791198633771-pflr3o36g7a`, scrollY 750.
- `1791198636403`: POPSTATE to Home, same boot, same scroller position 750, key `4oiztu8c`, idx 0.
- `1791198636409`: REACT_ROUTE Home, still 750.
- `1791198636418`: PAGEHIDE with persisted false, still 750.
- `1791198636445`: APP_BOOT with new boot `1791198636445-oo9dmsgey2`, Home at zero, navigation type navigate, same Home history key/index.
- `1791198636566`: PAGESHOW with persisted false.

Five new boots report `navigate`; one reports `back_forward`; none reports `reload`. The one `back_forward` boot proves history document reconstruction, while the five `navigate` boots require identifying what initiated new document navigation. No captured return restores BFCache. The app already has `history.scrollRestoration=manual`, with feed scroll/navigation state held in module memory, so discarding the JavaScript document destroys those bookmarks. This explains position loss after replacement, but does not explain why replacement is initiated.

Every recorded failing review return includes APP_BACK_REQUEST from ReviewRouteStack, which is shared by the button and custom swipe completion. There are no before/after trial labels. Do not label these records as an isolated native iOS traversal, or claim the normal button baseline survived, without separate labeled trials. The extra native POP through `/` was replaced to `/home` while retaining scroll 1779 in the same boot; that step did not itself restart the document.

There is no `notRestoredReasons` report here (null); it does not identify which BFCache constraint applied. beforeunload is unobserved because the optional probe was OFF. No new gesture, routing, animation or scroll-restoration fix follows from this trace.
