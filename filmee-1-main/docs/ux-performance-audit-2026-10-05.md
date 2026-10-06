# Filmee user experience and performance audit

Reviewed latest main `12e03082855d7e71cbbb5a613aee86f47f0d1bee`, which restores the Home film strip, repairs double-tap likes, and removes the offline-ready notice. Continued the unmerged `preview/production-hardening-audit` from `e8f633e16fd9a3cf4729a418687f4965a91c06a7`, preserving its submission, stale-response, and optional-cache fixes. This is a preview for approval, not a production merge.

## SAFE FIXES COMPLETED

| Finding | Small frontend change | Preserved behavior |
| --- | --- | --- |
| Entering the shell imported every major page; a landing visit also imported Home before the visitor began authentication. | Shell idle warming prepares Search and Compose for members. Other pages warm on existing pointer/focus intent. Public flow prepares login/signup during idle; Home prepares after entering login/signup. Data Saver suppresses optional background warming. | Lazy routes, outgoing-page coverage, review transitions, retained pages, existing navigation, and cache policies. |
| Home carousel, feed review art, review detail links, header suggestions, landing posters, and profile libraries discarded basic movie information during navigation. | Send known title/poster/backdrop/year/release information through the existing `titleSeed` route handoff. The existing movie page paints it immediately and fills in verified data afterward. | Same movie/TV routes and requests. Account actions remain disabled until verified detail data arrives. A personal review score/text is never treated as catalogue rating/synopsis. |
| Rapid form submissions could enter login, reset-email, email-check, or account-registration requests twice before React painted disabled buttons. | Immediate in-flight refs protect the existing requests; existing busy feedback appears on the first event. Failures unlock retry and preserve fields. | Authentication methods, SDK initialization, sessions, account payloads, validation, registration steps, and destinations. |
| Every feed card registered a document-scroll listener even when no tap was pending. | Only a card with a pending first tap listens for scroll cancellation. Successful, cancelled, expired, and unmounted gestures detach that listener. | The current 650ms double-tap window, keyboard activation, likes, and cancellation on scrolling/movement. |
| A release notification could fail to close if recording its optional dismissal flag threw; an obsolete watchlist read could show late feedback. | Use existing best-effort browser-storage helpers and ignore superseded reads. | Same notification conditions, cache keys, date logic, and watchlist reads. |
| An offline production startup exposed an uncaught optional analytics initialization error in one baseline run. | Skip network-backed metrics sends while explicitly offline and contain failure to import optional monitoring code. | Firebase authentication, analytics when connected, service worker installation/update/offline architecture. |

The previous preview's immediate composer submit protection, reply/detail response scoping, failed-like rollback, and cache-failure tolerance remain included. No unrelated architecture rewrite was performed.

### Journey review

| Journey | Inspection and verification |
| --- | --- |
| First landing / returning visit / refresh | Production-built mobile startup, local font and fixed poster slots, optional imports, small-screen overflow, cached asset/offline reload. |
| Sign in / sign up / auth completion | Existing forms, immediate busy state, repeated submits, preserved fields on rejection, original redirect/session paths; browser tests use synthetic requests. |
| Home / feed scrolling | Existing memoized cards, snapshot reconciliation, bounded pagination, image slots, pending-tap cancellation, and feed history. |
| Open review / Back / open again | Preserve eager review entry, known review content, shared shell, DOM identity, expanded text, exact previous reading position, and premium transition. Secondary replies load independently. |
| Movie entry / revisits / actions | Real carousel-to-details browser check holds the API response while title/art already render, then enables verified actions. Repeated revisit retains heading DOM and makes one shared catalogue request. Existing watchlist/watched/interest regressions exercise pending confirmations. |
| Search / profiles | Existing debouncing, stale-search cancellation, progressive results, saved library state, background fetches, and profile loading/error recovery. |
| Dialogs / sheets / keyboard | Existing immediate surfaces, draft recovery, viewport/caret handling, nested replies, close/history/scroll cleanup, and repeated opening; WebKit checks supplement Chromium emulation. |
| Review selection / rating / posting / new review | Existing composer request contract, immediate progress, same-turn repeated submits, failure/draft recovery, live feed publication, and opening the newly published synthetic review. |
| Replies / edit / major navigation | Existing conversation submission locks, obsolete-response guards, retained state, continuous opaque transitions, keyboard/discard behavior, notifications, Popular, News, and Experience routes. |

## IMPROVEMENT

- Landing no longer executes Home's optional route dependency tree before authentication begins. In the equal three-second observation window, window script resources dropped from **32 chunks / 607,450 decoded bytes** to **13 chunks / 352,231 decoded bytes**: **255,219 fewer bytes (42%) in this measured group**. This group excludes resources reported as module-preload links and service-worker precaching; it is not total application download size. Worker precaching remains unchanged.
- Movie navigation paints available content while its existing read is pending; revisiting preserves the existing cache/page instead of replacing it with an empty loader. Browser checks confirm one request for repeated opens of the same title and no disabled-action bypass.
- Rapid submits start one request while pending, acknowledge the first event, and recover through the existing retry flow. This is frontend protection, not server idempotency across tabs or lost acknowledgements.
- Idle cards perform no per-card scroll callback work. Gesture tests preserve double taps, keyboard opens, cancellation, and already-completed scrolling.
- Optional storage and monitoring failures no longer need to interrupt closing feedback or offline launch. No caching architecture was changed.

The entry bundle remains about **90.5 KB gzip**, compared with **90.4 KB** before this pass. This is an optional-work reduction, not an entry-bundle reduction. Measurements of heading readiness, CLS, and long tasks are recorded by `scripts/audit-mobile-startup.mjs`. Baseline and final timing runs overlapped other tests; they are not a controlled speed benchmark or proof of sustained 60fps on a physical phone. Production mobile startup had at most 0.0043 observed CLS, zero horizontal overflow, and no captured page errors in the final run.

### Validation

- Full client suite after the final TV-library check: **751 tests in 102 files passed**.
- Unchanged Functions suite: **15 tests passed**.
- TypeScript, production build, PWA build/bundle budget, and whitespace checks: **passed**.
- Production-built mobile check: normal first/return/offline visits, slow connection with 4× CPU throttling, and blocked storage at 320px: **passed**.
- New UX browser journeys: **12 desktop/mobile Chromium checks passed**, covering bounded warming, known movie shell/revisits, storage failure, authentication, and review posting/failure/retry/live-feed opening.
- Focused mobile WebKit: the initial 34-check run had **31 passed, 2 intentional Chromium-gesture skips, 1 timeout**. The timed-out dialog edit and the additional posting journey both passed on recheck: **33 distinct successful WebKit checks** in total.
- Full Chromium sweep (438 checks): **376 passed, 32 intentional project-specific skips, 30 failed**. It is not an all-green browser suite. Of those failures, 14 are the unchanged UI/catalogue expectation cases across two projects; two were desktop touch-driver mistakes corrected in the tests; the remaining 14 interaction/timeout/scroll/frame cases passed relevant isolated or fresh-checkout rechecks described below. The original sweep's failed exit remains reported; shared-run timing/state reliability still needs CI observation.

Browser failure investigation:

| Observation | Check and outcome |
| --- | --- |
| Legacy Home loading-copy and Popular 44px-target assertions | Reproduced against unchanged `e8f633e` on a separate server. Current UI has different Home copy and 24px Popular controls; design was preserved. |
| Landing autoplay/poster checks without catalogue fixtures | All three reproduced against unchanged `e8f633e`; the dev server has no successful live catalogue result. Existing unavailable state was preserved. |
| Two desktop history tests invoked touchscreen input on a non-touch project | Corrected test input to mouse on desktop, keeping touch on mobile. Both history journeys passed on recheck in both projects; no navigation product code was changed. |
| Double-tap, owner-approval, and long-typing timing failures | Relevant isolated Chromium rechecks passed; tight interaction/timeout assertions are sensitive to the shared runner. |
| Review motion-frame sampling failed repeatedly on the long-running shared Vite server | Passed on unchanged baseline and on a fresh checkout/server of the exact published `ecf24e2` tree, in both desktop/mobile Chromium. Animation/transition source is unchanged. Continuous viewport coverage, review readiness, retained DOM, and exact reading position have separate passing checks. No physical-device frame-rate claim is made. |
| Four narrow mobile review-return scroll assertions and one reduced-motion return assertion failed late in the shared-server sweep | Fresh-checkout rechecks passed all six dark/light 360/393/430px continuous-coverage/repeated-return cases, plus the reduced-motion case. Feed, image, navigation DOM identity and exact 270px return position were checked. The original sweep still reports those failures; no scroll/navigation architecture change was made to hide them. |
| Three mobile double-Back/native-scroll/native-Back takeover cases failed in the shared-server sweep | Double-Back and native-scroll passed in a fresh checkout/server. Native-Back failed again before the initial review opened when run third in that group; both unchanged baseline and the individual exact-source recheck passed. Gesture/history source was preserved. This is an intermittent test/interaction limitation, not a claimed native-gesture fix. |

The supported web TypeScript command is `npm run typecheck` (`tsconfig.web.json`). An additional unscoped `npx tsc --noEmit` includes native, Deno edge, admin scripts, and legacy test typing and reports missing environment packages and existing test typing errors in those unrelated targets; they were not rewritten in this audit.

To repeat the built-app check: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium node scripts/audit-mobile-startup.mjs dist /tmp/filmee-mobile-startup`. It blocks external services and supplies empty catalogue results to exercise the existing unavailable-state path, writes artifacts only to the output directory, and does not create production accounts/content. Populated artwork/detail navigation is checked separately in the browser fixtures.

## NOT TOUCHED

- Database/schema/data, document IDs, Firebase/Storage rules, API contracts, Functions/server/Netlify code, authentication/session architecture, existing user data, hosting configuration, service-worker caching/update lifecycle, and CSS/layout/design were not changed in this UX pass.
- Collection-wide profile/search/statistics reads and the 30 public requests used by the current two-week new-release algorithm may be expensive. Reducing them could change query/index architecture, result completeness/order, or intended catalogue coverage. A separate compatible backend/query plan is needed.
- Concurrent reaction/counter correctness, cross-tab or response-loss posting idempotency, media identity collisions, handle uniqueness, and disconnected-write recovery require backend/data/rule work. Existing security findings remain documented in `low-risk-hardening-2026-10-05.md` and are not represented as fixed here.
- Popular has some existing 24px-high controls. Enlarging visible controls or changing their hit-area layout is outside the requested design-preservation scope. Legacy browser expectations for 44px controls and removed Home content are reported rather than used to redesign the product.
- The 650ms single-tap arbitration delay is part of the current relaxed double-tap like behavior. Shortening/removing it changes supported gestures, so it remains unchanged.
- With no catalogue response and no fresh browser catalogue cache, the current landing showcase shows its existing unavailable message. Providing a permanent film snapshot or different failure design would change catalogue freshness/behavior or UI. Catalogue-dependent browser checks need configured services or fixtures; their unchanged-baseline failures are not treated as evidence of new UX regressions.
- Large Firebase/startup dependencies, full feed virtualization, changing retained-page architecture, aggressive whole-app preloading, new loading designs, and PWA precache strategy changes need separate behavioral/offline validation. No such rewrite or strategy change was made.
- Browser fixtures do not prove real Firebase write latency, account creation against production, physical iPhone keyboard behavior, installed-PWA upgrade behavior, or 60fps at every device refresh rate. WebKit emulation and synthetic-account tests preserve production data; device/staging checks remain separate.
