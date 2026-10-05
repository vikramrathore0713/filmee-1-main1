# iPhone navigation lifecycle diagnostics and edge-gesture preview

This preview retains the temporary diagnostics and adds one gesture-ownership change based on the labeled iPhone comparisons: in mobile WebKit browser mode, a review touch starting in the first 24 CSS pixels of the left edge never starts FILMEE's custom pan, prevents its touch events, or requests application Back. The browser handles that edge gesture. Swipes farther inside the review, installed PWA swipes and non-Apple browser swipes retain the custom handler. Routing, scroll restoration, animation, worker behavior and the normal Back button are unchanged. Physical iPhone validation of the new edge policy is still required; the previous trace proves the extra reload, not its exact internal browser initiator. Main remains unchanged.

The initial diagnostic build blocked the PWA library's automatic page reload callback. The supplied iPhone trace reproduced document replacements without ever reaching that callback, so normal PWA update reload behavior was restored before the labeled comparisons and remains enabled.

## Open and copy the panel

1. Open `https://filmee-1-main1-git-preview-home-vertical-swipe-harry-team3.vercel.app/?navDebug=1&scrollDebug=0` on iPhone. Sign in normally if needed.
2. Tap **NAV DEBUG** above the bottom navigation on the right. The current build says **PWA AUTO RELOAD unchanged**. The original blocked experiment remains accessible at its immutable deployment; use the branch preview link above for the edge-ownership preview. Manually refresh once after opening the new deployment to load its code before beginning the trial.
3. Tap **CLEAR TRACE** once before the comparison. This clears diagnostics only and keeps the current BOOT_ID.
4. Scroll down Home, open a review, tap **Mark app Back**, close the panel with **NAV DEBUG**, then press FILMEE's normal Back button. Open the panel again and tap **Capture after**, then **COPY TRACE**. Paste it back with the label “FILMEE Back.”
5. Open the same review, tap **Mark edge Back**, close the panel, then swipe right starting at the physical left edge. Reopen the panel, tap **Capture after**, then **COPY TRACE**. Paste it back with the label “iPhone edge Back.” Do not clear between these two tests. The new policy should log `REVIEW_EDGE_SWIPE_NATIVE` when Safari delivers touchstart; that means FILMEE declined its custom pan, not that native Back has already completed. A successful browser traversal should show POPSTATE/Home with the same BOOT_ID and preserved reading position, without a custom `REVIEW_SWIPE_COMMIT`, app `history.go(-1)` or subsequent full-page reload. If Safari does not deliver touchstart, native Back can succeed without the new marker.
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

Both the normal review Back button and application swipe completion request `navigate(-1)` through `ReviewRouteStack`; a native browser Back can deliver `POPSTATE` without an `APP_BACK_REQUEST`. No browser Back interception was added. The new policy leaves mobile WebKit's 24px browser edge untouched and records `REVIEW_EDGE_SWIPE_NATIVE` when observed. Additional records label committed app swipes (`REVIEW_SWIPE_COMMIT`), confirmed Back-control/link clicks (`NAVIGATION_CLICK`), and actual JavaScript History method requests (`HISTORY_CALL`, including arguments and stack). The wrappers preserve arguments, receiver, return values and thrown errors, and restore original methods on Stop. Read-only methods are skipped safely. Where the browser supports the Navigation API, passive `BROWSER_NAVIGATE` events record navigation type, destination URL/same-document identity and user initiation; no intercept or preventDefault is called. Unsupported browsers record `BROWSER_NAVIGATION_API_UNAVAILABLE`. Boot snapshots also include user agent, time origin, referrer and top-level frame status. Error and form-submit logs identify other possible document-navigation sources.

## Local validation and limits

Tests verify entry-point boot identity, a bounded persistent journal, lifecycle context, optional probe cleanup, clipboard/clear behavior, callback wiring, History call forwarding/exception preservation, and non-intercepting Navigation API observation. Complete-app mobile Chromium tests compare the actual FILMEE Back button with actual browser history traversal, identify a committed interior app swipe with one history.go(-1), and verify the restored PWA callback records LOCATION_RELOAD before genuinely reloading. Edge-ownership tests use the observed iPhone identity to verify that browser-mode edge touches remain unprevented with no application Back; Chromium then performs its own edge history traversal, retaining the same feed DOM, expanded review, boot and scroll position. Separate cases keep custom edge Back in the iPhone standalone PWA and Android browser. Direction/environment units cover the 24px boundary and desktop-mode iPad recognition. The earlier isolated reload-blocking experiment remains tested in units. These checks do not reproduce Safari's physical gesture or prove that the new policy resolves its reload.

There is no physical iPhone access in this environment. Three labeled traces now establish a surviving document for the normal button and middle swipe, and a separate full-page reload after the edge swipe. The targeted preview tests single ownership of the browser edge; it needs the user's physical edge trace before merge. A same-document SPA return does not require BFCache.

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

There is no `notRestoredReasons` report here (null); it does not identify which BFCache constraint applied. beforeunload is unobserved because the optional probe was OFF. This initial unlabeled trace alone did not justify a gesture, routing, animation or scroll-restoration fix. The subsequent labeled comparisons below provide the basis for the current narrow edge-policy preview.

## Labeled iPhone comparisons on build 66ec1466f4f5

All three comparisons used the same immutable Safari preview origin, normal browser mode (`standalone: false`), the baseline beforeunload probe OFF, and normal PWA auto-reload behavior. They used different reviews/reading positions and the middle trial used a later Home history entry; they are evidence about the observed paths, not a controlled proof of every browser internal.

| Return | Custom swipe start | Application history requests | Document outcome | Home position |
| --- | --- | --- | --- | --- |
| FILMEE Back button | None | One `history.go(-1)` | BOOT_ID unchanged; no pagehide/reload | 1480px retained |
| Left-edge swipe | x=4px | One `history.go(-1)` | Home POP succeeds, then separate cross-document reload and new boot | 1910px initially retained, then 0px |
| Middle swipe | x=187px | One `history.go(-1)` | BOOT_ID unchanged; no pagehide/reload | 4243px retained |

The failed edge return records this exact sequence on old boot `1791199720456-5s2ntdjbul4`:

- `1791199952063`: REVIEW_SWIPE_COMMIT, startX 4, distance 368.67px, followed by APP_BACK_REQUEST.
- `1791199952064`: HISTORY_CALL `go(-1)`; the trace contains only one Back request.
- `1791199952083`: BROWSER_NAVIGATE `traverse` to Home, destination.sameDocument true, userInitiated false.
- `1791199952084`: POPSTATE Home at 1910px, history key `xcml1t0l`, idx 1.
- `1791199952093`: REACT_ROUTE Home still at 1910px.
- `1791199952126`: BROWSER_NAVIGATE `reload` to the same Home URL, destination.sameDocument false, userInitiated false. This is 42ms after POPSTATE. No application LOCATION_RELOAD or PWA callback is recorded.
- `1791199952145`: PAGEHIDE persisted false, still at 1910px.
- `1791199952222`: APP_BOOT on new boot `1791199952220-q3thrp16y1n`, new performance.timeOrigin, Home at zero with the same Home history identity.
- `1791199952435`: PAGESHOW persisted false.

The replacement document's Navigation Timing entry reports `navigate` even though the outgoing document's Navigation API records the triggering operation as `reload`. The new boot/time origin and lifecycle sequence establish a real document replacement despite that difference. `userInitiated: false` does not identify the requesting code. There is no second History Back call, new worker activation, controllerchange, PWA automatic reload callback, navigation click, form submit or recorded error in the failing interval. Do not describe this as a proved double-Back request or blame PWA activation.

The middle trial commits at `1791200423969` with startX 187 and distance 227px, calls `go(-1)` once, and reaches Home POPSTATE at `1791200423974`. At Capture after (`1791200428911`), it retains boot `1791199952220-q3thrp16y1n` and scrollY 4243, with no pagehide, new boot or reload. The custom swipe and `navigate(-1)` can therefore complete without discarding the app on this physical iPhone. The edge-specific interaction is the targeted candidate; reserving that edge is a preview to validate, not an assertion that the exact WebKit reload initiator is already known.
