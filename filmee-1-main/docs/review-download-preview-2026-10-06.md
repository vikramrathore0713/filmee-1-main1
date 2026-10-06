# Reference review downloads — 2026-10-06

Preview branch: `preview/fix-undo-repost-profile`. Baseline is the latest reviewed main,
`120e948adcde73937299286296c8332e86d85983`, which merged the approved complete
Profile Activity fix. The same preview branch is reused as requested; all earlier
approved repost, immediate Undo, complete Activity and ticket changes are preserved.

## Download design

- Match the new reference with a tall rounded poster on the left. The right column
  holds the original-cased title, movie/TV year, native rating below the metadata,
  and reviewer photo plus handle. There is no "Reviewed recently" or other timestamp.
- The review sits inside a large rounded panel beneath the author. Its outline,
  subtle highlight and opening quotation mark use the exact native rating accent,
  including each word verdict and the star-rating color thresholds.
- The actual Filmee mark and FILMEE wordmark sit beneath the poster at the extreme
  bottom-left. Unavailable reviewer photos use an initial.
- Default dark mode uses Filmee's black/charcoal surfaces. Light mode uses warm
  white surfaces and dark text. Preview and saved PNG follow the selected app
  theme; an open preview also updates when the theme changes.
- Native word verdicts retain Manrope uppercase lettering, translucent accent
  gradient, colored rail and border. Native five-star ratings retain half fills.
  Both styles remain slightly wider for prominence.
- Story (1080×1920, 9:16) remains the initial selection. Square (1080×1080) and Wide
  (1600×900) adapt the same layout. The original saved poster takes priority;
  alternate artwork remains a fallback. Long text/title/handles retain their full
  wording, paragraphs no longer receive duplicate blank lines, and Story text and
  branding stay within its safe area. Spoiler protection and native mobile saving
  remain intact.
- The earlier broken-image decode fallback and object URL cleanup are preserved.

## Latest tall-poster reference validation

This update is a new commit on top of `ad34d82cfd34450e62ef7f7e4d2ad886e0260670`,
retaining all three earlier unmerged preview commits. Main remains unchanged.

- 68 focused unit/component tests passed across six files: review sharing, native
  verdict/star ratings, review detail, card actions and theme preference.
- 53 distinct desktop/mobile Chromium browser checks passed across the combined
  run and focused recheck. One desktop-only touch check was skipped; its mobile
  counterpart passed. Actual PNG checks cover both themes, all three export sizes,
  every native rating accent, full wording, title/handle fitting, poster/avatar
  pixels, bottom-left branding, half-stars, initial Story selection, broken-photo
  fallback and theme agreement between preview and saving. Modal safe areas and
  Home scroll position after saving/closing also passed.
- The combined run passed 51 checks and two half-star pixel checks also counted
  the new matching-color panel outline. Those checks now inspect the rating header;
  both desktop and mobile rechecks passed without changing the application renderer.
- The fixture renderer produced 42 PNGs and passed canvas bounds, complete review
  wording, title/handle presence and Story safe-area checks. Final exported samples
  were visually inspected.
- TypeScript, production/PWA build, whitespace and bundle budget checks passed.
  Final entry bundle: 91.3 KB gzip.
- The full client suite and WebKit checks below were performed on the earlier
  preview; they were not rerun for this scoped canvas-layout update. Direct hosted
  browser verification is unavailable under the workspace's Vercel network policy.

## Earlier native rating correction validation


The user requested the original app rating UI while retaining the new download
layout. The correction restores the existing verdict badge drawing treatment and
loads the native local Manrope font before export. That earlier layout used a compact poster header; the current tall-poster layout
replaces it while retaining the native rating rendering and default Story selection.

- **28 focused unit/component tests passed** for sharing, detail and native verdicts.
- **18 browser checks passed**: six each in desktop Chromium, mobile Chromium and
  iPhone WebKit. They check actual native accent pixels, white Manrope verdict
  lettering, compact width, complete review text, posters/avatar pixels, all three
  export sizes, initial Story selection, broken-avatar fallback and colored half-stars.
- **42 PNGs passed** text bounds, complete wording, title/handle and Story safe-area
  checks; Story and Wide samples were visually inspected.
- TypeScript, production/PWA build, bundle budget and whitespace checks passed.
  The corrected entry is **91.0 KB gzip**, with 68 JavaScript chunks.

## Validation before the rating correction

| Check | Result |
| --- | --- |
| Complete client suite | **805 passed in 105 files** |
| Functions | **15 passed** |
| TypeScript | Passed |
| Production/PWA build and budget | Passed; entry **90.9 KB gzip** |
| Integrated desktop/mobile Chromium | **64 distinct checks passed across combined run and focused rechecks** |
| Integrated iPhone WebKit | **13 distinct checks passed across combined run and focused rechecks** |
| Export render QA | **42 PNGs** passed complete wording, title/handle, canvas bounds and Story safe-area checks |
| Whitespace | Passed |

The integrated browser checks include complete Activity history for own/other
profiles, partial-load retry, older reposts, retained Home/Profile navigation,
immediate Undo/failure recovery, deletion, actual poster/avatar pixels, all export
dimensions, unavailable-photo fallback, mobile saving and visible ticket arrival.
Additional export/layout/star checks passed before updating to the newest main;
the exporter source remained identical during that update.

The initial integrated Chromium run passed 62 checks and missed the final tiny
ticket frame in two cases. The initial WebKit run passed 11 checks, missed that
frame once and exceeded the Home-save test deadline during concurrent heavy checks.
Final ticket sampling follows the mounted animation and verifies visible arrival
(opacity ≥0.9 and width ≥35px within 10px of Profile), observed shrink and removal.
All eight Chromium ticket checks and all five affected WebKit checks passed on
focused recheck. The WebKit Home-save recheck used a 60-second test deadline and
completed in 21.7 seconds. No animation/application code was changed to accommodate
these rechecks.

Browser tests use synthetic accounts/posts and actual components; export tests use
the real canvas exporter. A read-only query probe with a nonexistent UID confirmed
the missing composite-index issue in the previous Activity version; the preserved
latest-main implementation uses account equality scopes without requiring those
indexes. No real accounts, posts or interests were changed.

No backend, Firebase rules/index deployment, authentication, stored-data or PWA
caching changes are included. This is browser emulation, not a physical installed-PWA
check. This preview has not been merged and requires separate user approval.
