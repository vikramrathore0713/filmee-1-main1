# iPhone edge-swipe investigation and release validation

Reviews reserve the first 24 CSS pixels of the left edge for native Back in Apple mobile WebKit browser mode. FILMEE does not start a custom pan, prevent touch events, or request application Back for a gesture starting there. Interior swipes, installed PWA swipes, Android swipes, and the normal Back button keep their existing behavior.

The user validated the change on a physical iPhone and approved merging it. The temporary NAV DEBUG panel, lifecycle instrumentation, diagnostic PWA callback, and experimental build flags have been removed for release. Normal service-worker registration, update checks, and the PWA library's default update reload remain enabled. The offline-ready toast is hidden while signed out, including sign-in and sign-up.

## Physical iPhone validation on build dd9fb7a4d7f3

The supplied trace came from Safari browser mode on iOS 18.7 at the immutable preview origin `https://filmee-1-main1-1on7zj0nf-harry-team3.vercel.app`.

| Edge swipe | Start x | Return to Home | Home position |
| --- | --- | --- | --- |
| First review | 11px | POPSTATE at 1791201852601 | 1289px retained |
| Second review | 9px | POPSTATE at 1791201858058 | 3277px retained |
| Third review | 11px | POPSTATE at 1791201861170 | 4851px retained |

All three returns retained boot `1791201848640-7gx3w9vh2uy` and the same document time origin. Each recorded REVIEW_EDGE_SWIPE_NATIVE, then one same-document browser traversal. None recorded a custom swipe commit, application History Back request, subsequent pagehide, or new boot.

An earlier full reload created that boot at 1791201848640, before the first review opened at 1791201851445. The Navigation Timing value `reload` continued to describe this document's initialization throughout the later same-document swipes; it does not indicate that each swipe reloaded.

These three captured trials validate the targeted behavior on the user's iPhone. They do not identify the exact internal WebKit initiator of the earlier failure or establish that every possible navigation path has been reproduced.

## Automated regression coverage

Direction/environment units cover the 24px boundary, desktop-mode iPad recognition, standalone PWA behavior, and non-Apple browsers. Complete-app mobile Chromium tests verify the normal Back button, browser Back, and interior swipe retain document identity, expanded feed state, and reading position. Edge tests use the observed iPhone identity to check unprevented browser edge touches with no application Back, and verify custom edge Back remains available in installed PWA and Android cases.

Those tests use observers owned by the tests and do not require shipping a debug panel. Chromium emulation verifies application policy and Chromium traversal; the user's physical Safari trace supplies the iPhone validation above.

## Archived investigation evidence

The following findings describe older diagnostic builds. The panel and diagnostic controls are no longer shipped.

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

There is no `notRestoredReasons` report here (null); it does not identify which BFCache constraint applied. beforeunload is unobserved because the optional probe was OFF. This initial unlabeled trace alone did not justify a gesture, routing, animation or scroll-restoration fix. The subsequent labeled comparisons below provided the basis for the edge policy validated above.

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

The middle trial commits at `1791200423969` with startX 187 and distance 227px, calls `go(-1)` once, and reaches Home POPSTATE at `1791200423974`. At Capture after (`1791200428911`), it retains boot `1791199952220-q3thrp16y1n` and scrollY 4243, with no pagehide, new boot or reload. The custom swipe and `navigate(-1)` can therefore complete without discarding the app on this physical iPhone. The edge-specific interaction supported reserving the browser edge; the follow-up physical validation is documented above. The exact internal WebKit reload initiator remains unproven.
