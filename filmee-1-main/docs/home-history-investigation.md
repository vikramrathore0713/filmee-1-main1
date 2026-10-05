# Home position resets during browser Back

## Scope and evidence

Investigated from main `db254b45dee0c329bc1bcd7b669abb2c6d6ef65f`, continuing the unmerged `preview/home-vertical-swipe` branch. Instrumentation was added before changing navigation behavior. Two failures reproduced in the complete application using real Chromium browser Back traversal, local account/feed providers and a 440 × 956 mobile viewport. In both, the feed automatically changed from `window.scrollY = 2000` to `0` after Back.

This environment cannot exercise the physical iOS Safari/PWA edge gesture. The tests prove what FILMEE did after browser history traversed backward; they do **not** prove that a particular iPhone touch generates that traversal or whether iOS and the app both commit Back. Safari device confirmation still requires the opt-in trace.

## Confirmed failure 1: duplicate Home entry

Before the fix, `GlassHeader` always executed `navigate('/home')` when its wordmark was tapped, including when Home was already active. This generated a second Home entry with a new router key. The first entry had a saved position of zero.

The baseline test tapped the actual wordmark, expanded review four, scrolled to 2000px, then invoked browser Back. The trace recorded:

1. Event 348: trusted `POPSTATE`, router index `1 → 0`, pathname still `/home`, scroll still 2000px.
2. Event 350: `RouteScrollRestoration` selected the old entry's target `0`, even though its previous page was the same `/home` and its previous position was 2000px.
3. Event 351: `WINDOW_SCROLL_API`, arguments `{ top: 0, left: 0, behavior: 'auto' }`, stack originating in `RouteScrollRestoration.scrollInstantly`.
4. Subsequent paint: scroll zero. Home `node-16`, feed `node-15` and document scroller `node-1` were all unchanged. Expanded review state and feed content height were unchanged.

The defect was a scroll-management effect triggered by a history-key change, not DOM destruction or a fetch.

## Confirmed failure 2: signed-in landing history bounce

The normal public flow was landing `/` → sign-in `/login` (push) → `/home` (replace). This left an older landing entry. Back returned to that entry. `AppRoutes` selected `PublicFlow`, destroying `Layout`, its retained outlet, Home, the feed DOM and local expanded-review state. `Landing` then found the signed-in user and replaced the URL with `/home`. A fresh Layout/scroll scope initialized at zero.

The baseline test used the actual landing and sign-in UI with a local authentication provider, then expanded review four and scrolled to 2000px. Browser Back produced:

1. Event 432: trusted `POPSTATE`, index `1 → 0`, `/home → /`, still at 2000px.
2. Events 433–435: Layout, retained outlet and Home unmounted.
3. Event 481: public scroll-restoration effect ran with target zero after the content height collapsed.
4. Events 496–497: feed `node-22` and Home `node-23` detached.
5. Event 510: landing redirect replaced `/` with `/home` at index zero.
6. New Home `node-85`, feed `node-86` and a new scroll-restoration scope appeared at zero. The document scroller remained `node-1`.

The boot ID remained `filmee-muuk87xt.p7`; no document reload or pagehide/pageshow cycle occurred during this Back operation. Development Strict Mode also replays effects on new mounts; those replays have the same instance IDs and are distinct from the actual old/new Home DOM IDs above.

## Requested findings for the reproduced failures

| Observation | Duplicate Home Back | Signed-in landing Back |
| --- | --- | --- |
| `popstate` fired | Yes | Yes |
| Browser history moved backward | Yes, index 1 → 0 | Yes, index 1 → 0 |
| Pathname changed | No | Yes, `/home → / → /home` |
| Boot ID changed | No | No |
| Document actually reloaded | No | No |
| Home/Feed remounted | No | Yes; feed DOM replaced |
| Primary document scroller remounted | No | No |
| `scrollTo` called by application | Yes, target zero | Yes, after the shell was removed |
| Old Home entry restored its zero bookmark | Yes | No; an old landing entry destroyed Home |
| Duplicate Home entry present before Back | Yes | No; landing redirect subsequently created one |
| Feed data cleared by interaction | No | No; the new Home reconstructed its feed from cache and subscriptions |
| Feed replaced by a loading state | No | No; the route switched to public flow instead |
| Expanded review state involved | Retained, not the trigger | Lost because its parent unmounted |

## Changes

- `RouteScrollRestoration`: same full URL and account scope with a different history key now updates bookkeeping without calling scroll APIs. Actual different pages and query URLs keep their existing restoration behavior. This also handles duplicate entries left by older versions.
- `RetainedRouteOutlet`: same-URL entry changes retain the live page's position. Its local Back stack now follows `REPLACE` instead of retaining phantom tab entries.
- `primaryNavigation`, `LiquidNavigation`, `GlassHeader`, `Videos`: active tab/Home wordmark taps are no-ops. Switching between the four root tabs—Home, Popular, Notifications and one's own Profile—replaces the root tab slot. Create, search, movie/person/public-profile/review routes and content actions keep legitimate push/Back semantics.
- `MemberLandingBoundary` and `AppRoutes`: authenticated landing redirects resolve while retaining the current shell location. The obsolete public entry is replaced without mounting public flow or destroying Home. Signed-out landing and password email-action URLs keep their existing flow. This preserves the existing signed-in landing redirect behavior; it does not intercept arbitrary browser Back or document navigation.
- `Home`: consuming a notification's `openPostId`/`openPostType` preserves `history.state.key`, `idx`, other user state and modal metadata. Previously `replaceState({})` discarded the router's history identity. This was independently found in the audit; it was not the trigger for the two baseline reproductions.

No motion, gesture thresholds, global touch CSS or backend behavior was changed for these fixes. Full-screen reviews still push seeded `reviewNavigation` history state. Inline “Show more” only updates the individual text component and does not navigate.

## Regression checks and physical-device tracing

Automated checks exercise legacy duplicate Back, real sign-in history Back, two browser Back traversals while a full-screen review closes, active Home no-ops, consumed notification Back, normal fast/slow review swipe returns, background updates, root tab history, detail Back, dialogs and preserved cached content. They assert DOM identity, exact reading position, expansion state and unchanged feed subscription counts.

Validation passed: 687 unit tests in 97 files; 35 distinct mobile Chromium browser checks across the Home history/gesture, shared-navigation and review suites; TypeScript; production PWA build and bundle budget (entry 90.2KB gzip). The diagnostics also identify a deliberate real reload using a new boot ID and `beforeunload`/`pagehide`, unlike the two same-document baseline failures. These checks include emulated iPhone platform/standalone flags, not physical Safari/PWA execution.

For the physical iPhone test, open `/home?scrollDebug=1` on the preview, reproduce the hard right swipe, then use **Save scroll trace**. The trace stays local and includes boot identity, observed history keys/indexes and direction, full URL, sanitized history state, actual React route, window/internal scroll, component/DOM identities, `popstate`, `pageshow.persisted`, `pagehide.persisted`, `beforeunload` and script navigation/scroll call stacks. Its history ledger only contains entries observed after tracing began; browsers do not expose their entire prior stack. `/home?scrollDebug=0` disables tracing. Normal visits do not wrap native APIs or run the sampling loop.
