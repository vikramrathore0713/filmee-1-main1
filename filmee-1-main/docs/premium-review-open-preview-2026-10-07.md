# Premium review opening preview — 2026-10-07

## Baseline and scope

Preview branch: `preview/premium-review-open`, created from latest main
`c8196c4b8c948fdd8a6a70abe7235eb0cc5bbb29`. Main's recent change merged
swipe interruption recovery and smoother retained-page navigation. This pass
keeps those gesture safeguards and the existing review/feed design.

The principal delay was the card's 650 ms single-tap reservation for double-tap
liking. Review body/padding and keyboard activation now navigate immediately.
Artwork/profile controls retain their separate double-tap behavior; explicit
actions, spoilers and media controls retain their own interactions.

## Interaction and data path

- Pointer-down applies the existing 0.988 press scale, subtle surface tint and
  75 ms release. Native focus uses `preventScroll` so a tall card does not jump.
- Review navigation carries the complete on-screen review into a retained
  detail layer. No database read, authentication refresh, poster decode or
  route loader precedes navigation. The core detail code remains eager.
- One shared IntersectionObserver prepares cards within 160 px of the viewport;
  hover/down also prepare the route and seed. Preparation performs no database
  reads. The Home document, images, posts, expanded state and pagination remain
  mounted beneath the detail layer.
- Review and reply requests begin after the first paint opportunity. Known
  review content remains visible while requests are slow or offline. Only the
  replies region gains static skeleton rows after 200 ms.
- Account-scoped, session-only LRU limits: 32 reviews, 32 feed seed references,
  16 reply threads and 48 author records. Review/reply freshness is 30 seconds;
  author freshness is 120 seconds. Requests deduplicate, have 12-second
  deadlines and permit at most eight pending reads per resource. Reply-author
  enrichment uses four workers, with stats and profile reads parallel.
- A retained, unchanged feed object reopens the newer cached detail. Background
  reads merge around optimistic reactions/replies. A new feed snapshot can
  replace the seed. Account changes clear resources and invalidate old requests.
- Changes to router callbacks during the outgoing POP do not restart the review
  lifecycle or overwrite refreshed content with the original seed. A late
  canonical-ID response cannot navigate forward again after Back.
- Firestore failures now reject separately from a missing review; failed quiet
  revalidation cannot erase the review already displayed.
- Ordinary push/Back uses a browser compositor animation: 14 px translation,
  0.94–1 opacity, 200 ms, `cubic-bezier(0.22, 1, 0.36, 1)`. The feed stays
  stationary. Interactive Back retains full-width finger tracking and existing
  velocity-aware settling. Reduced motion completes immediately. Navigation
  does not animate layout, blur or image filters.

## Feedback and instrumentation

`utils/haptics.ts` centralizes selection, light/medium impact, success and error.
Capacitor native hosts use the native Haptics plugin; other native hosts can
register a native driver. Browsers/PWAs stay silent, without Vibration API
fallback. Feedback debounces accidental repeats and respects reduced motion.
Native selection prepares/changes/ends the iOS generator; only the change emits
feedback, and navigation never awaits the bridge.
The optional review selection fires at confirmed release, immediately before
navigation: a pointer-down that becomes scrolling must never vibrate.
Likes, bottom navigation, rating choices and review/reply submission outcomes
use the semantic utility.

Browser marks are `filmee:reviewPointerDown`, `filmee:navigationStart`,
`filmee:reviewShellPaint`, `filmee:reviewInteractive` and
`filmee:reviewDataUpdated`. The prefix avoids the reserved browser legacy name
`navigationStart`. `filmee:reviewOpenToShell` and the bounded measurement accessor
support profiling. Shell/interactive marks represent the second animation-frame
paint opportunity, not a network milestone or hardware frame measurement.

The regression suite also exposed a video portal autoplay race: the effect ran
before the video ref mounted. A callback ref now starts playback when the video
node actually exists.

## Validation

- Client: all 819 cases verified. The latest full run passed 818; its one native
  Node child-process test was blocked by sandbox `spawnSync EPERM` and passed
  when rerun with the environment's network permission. After the final cache,
  outgoing-route and native-selection fixes, 79 affected tests passed again.
- Cloud Functions: 15 passed.
- TypeScript, production build, PWA/build budget and whitespace checks passed.
  Final entry is 98.7 KB gzip; 68 JavaScript chunks checked.
- Browser: 154 distinct scenarios verified across the broad regression run and
  corrected focused runs, with 24 platform-specific skips. The complete review
  pass was 55 passed / 13 skipped; the final changed paths passed a further
  25 browser tests with one desktop native-touch skip.
  Coverage includes actual Home lifecycle/scroll traces and existing fluid-tab
  gestures, in addition to the seeded detail fixtures.
- Isolated cached-content/700 ms network check: desktop down-to-navigation
  2.5 ms, navigation-to-shell 178.8 ms; mobile 1.9 ms and 129.8 ms. Earlier
  isolated software-headless samples ranged about 128–209 ms for shell marks;
  one 208.9 ms desktop sample missed the strict optional 200 ms profiling budget.
  Under concurrent unit/build contention another sample was 426 ms. These are
  development-server measurements, not a production/hardware SLA.
- Confirmed native touch first visible press samples: 31–48 ms. Bridge calls
  are mocked; physical feedback is not verified.

The initial broad browser run reported failures from runner contention, fixture
scrolling inside the initial restoration window, and desktop assertions that
ignored the 76 px sidebar origin. Diagnostics distinguished these from the
retained-card cache overwrite found and fixed by the added reopen assertion.
All affected functional cases have passing reruns. Desktop/mobile screenshots
were inspected with the existing detail layout preserved.

Browser fixtures replace account/database providers, while the Home tests run
the real app/router and retained Home components. Slow-read tests delay responses
700 ms; stalled-read tests never resolve. Browser tests verify repeated opens,
cached reply/content reuse, exact scroll and DOM identity, keyboard/reduced motion,
native touch cancellation, and mocked native-bridge feedback.

Latency budgets run with `FILMEE_PERFORMANCE_BUDGETS=1`, one browser worker and no
concurrent builds/unit workers. `FILMEE_SCROLL_DIAGNOSTICS=1` attaches scroll
traces for review-navigation tests. Fixture scrolling explicitly models user
intent; bare `scrollTo` during an initial restoration guard would otherwise be
corrected by the application. Desktop gesture assertions measure displacement
from the actual sidebar inset rather than assuming a zero origin.

## Physical device follow-up

No physical iPhone or Android device, WebKit runtime or native actuator is
available in this workspace. Chromium touch/viewport checks are not physical
device validation. Software headless frame samples include missed frames, so
this preview does not claim consistently measured 60 fps on hardware.

Before production approval, test the published preview on an actual iPhone
(Safari and installed PWA/native host) and Android (Chrome and native host):

1. Open/back through several reviews repeatedly; verify original images, expanded
   text, pagination, likes/reposts and exact scroll position remain.
2. Repeat with slow networking, then offline after opening a review. Known review
   content and Back must remain usable; only replies should load separately.
3. Try vertical reading, diagonal pans, cancelled Back, rapid Back/Forward and
   navigation interrupted by a new touch.
4. Check reduced motion, keyboard/focus behavior and native semantic feedback.
   Scrolling should produce no haptic; browsers/PWAs should remain silent.
5. Profile cold/warm taps and compositor frames using Safari Web Inspector and
   Chrome remote debugging, including real poster artwork and feed sizes.

Main remains unchanged. Merge is reserved for explicit approval of this preview.
