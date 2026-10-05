# Home scroll reset investigation

This temporary instrumentation observes the existing app. It does not alter gesture thresholds, navigation, scroll restoration, feed fetching, keys, or rendering conditions.

## Capture on the affected phone

1. Open the preview with `?scrollDebug=1`, for example `/home?scrollDebug=1`. Sign in normally if needed. The flag stays enabled in this browser tab across app navigation.
2. Scroll down Home, open the affected full-screen review, and repeat the interaction that unexpectedly returns Home near the top.
3. Immediately tap **Save scroll trace**. Save `filmee-scroll-trace.json` and attach it to the investigation.
4. To turn diagnostics off, reload `/home?scrollDebug=0`.

The trace is kept locally with a bounded event buffer. Nothing is uploaded automatically. It contains route/post/account identifiers and diagnostic state, but no review text, authentication tokens, or history-state payloads. The trace button only exists when diagnostics are enabled. Detailed measurements can affect performance, so use this mode to capture the failure, not to assess animation speed.

Developers can also access `window.__FILMEE_SCROLL_DEBUG__`, call `.mark('label')`, inspect `.entries` and `.snapshot()`, or call `.download()`.

## Interpret the event at the jump

Each event includes the document ID (`performance.timeOrigin`), monotonic timestamp, browser history key/index, route, `window.scrollY`, document/body/Home/feed/review geometry, computed overflow, viewport measurements, and visible/expanded post IDs. DOM elements and component instances have persistent identities. These diagnostic IDs never become React keys.

| Candidate | Evidence to inspect |
| --- | --- |
| Same scroller reset | `POSITION_DROP` with unchanged document/Home/feed element IDs; inspect the immediately preceding events. |
| Scroller or feed DOM replaced | `SCROLLER_UNMOUNTED`, `SCROLLER_MOUNTED`, `ELEMENT_REF_DETACHED`, and changed element IDs. |
| Content height collapsed | `FEED_HEIGHT_DROP`/`FRAME` geometry, expanded-text measurements, feed count, and loading/error commits. |
| Feed changed/reordered | `HOME_SNAPSHOT`, `HOME_BUILD_FEED_EFFECT`, and `REACT_STATE_COMMIT` feed reference/count/order. |
| React navigation/remount | `NAVIGATION_API`, `POPSTATE`, `REVIEW_CLOSE_REQUEST`, component instance IDs, and account/route/retained-entry keys. |
| Explicit scroll/focus | `WINDOW_SCROLL_API`, `ELEMENT_SCROLL_API`, `SCROLL_TOP_SET`, `FOCUS_API` with caller stacks; restoration effect/guard events. |
| Scroll ownership changed | Document/body/review IDs and scroll offsets, computed overflow/height, `DOCUMENT_LOCK`/`DOCUMENT_UNLOCK`, and style mutations. |
| Real document refresh | A new document ID/navigation type, `PAGE_HIDE`/`PAGE_SHOW`, and `PREVIOUS_DOCUMENT` containing the end of the preceding document's trace. |

The document/window is Home's primary vertical scroller. `.home-stream` and its list are tracked separately to detect DOM removal and height collapse. The overlaid `.review-route-scroll` is the full-screen review's own vertical scroller. Root/body scroll-lock styles are recorded to detect ownership changes rather than interpreting every zero offset as a remount.

React development Strict Mode replays effect setup/cleanup. A `COMPONENT_UNMOUNT` followed immediately by `COMPONENT_MOUNT` **with the same instance and connected DOM IDs** is that replay; it is not proof of a destroyed Home/feed DOM. Confirm actual replacement using the DOM events and changed identities. Production previews do not perform that development effect replay.

The browser regression uses the complete `App`, account guard, router, retained outlet, and review stack with local feed providers. It checks browser/PWA flags, an expanded review at 2000px, native vertical reading gestures, fast/slow horizontal returns, Back button, background snapshots/profile updates, viewport changes, and nested share/reply dialogs. It exports traces for inspection. Chromium emulation does not establish the cause of a physical iPhone/WebKit failure; the device's failing trace is still required when that failure does not reproduce locally.
