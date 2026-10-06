# Reference review downloads — 2026-10-06

Preview branch: `preview/fix-undo-repost-profile`. Baseline is the latest reviewed main,
`120e948adcde73937299286296c8332e86d85983`, which merged the approved complete
Profile Activity fix. The same preview branch is reused as requested; all earlier
approved repost, immediate Undo, complete Activity and ticket changes are preserved.

## Download design

- Charcoal background; rounded portrait poster at upper left; original-cased movie
  title and movie/TV type plus year at upper right.
- Filmee's original compact verdict badge: translucent accent gradient, colored
  left rail and border, subtly rounded corners and white Manrope uppercase text.
  The badge fits its label rather than stretching across the header. Star reviews
  retain the native five-star/half-star rating.
- Circular reviewer photo and handle below the header, with the actual Filmee mark
  at the right. An unavailable photo uses a reviewer initial.
- Plain sans typography, strong title/handle hierarchy and generously spaced review
  text follow the supplied reference. There is no backdrop behind the reading area.
- Story (1080×1920, 9:16) is the initial selection. Square (1080×1080) and Wide
  (1600×900) retain responsive versions of the same design. Posters retain their
  portrait proportions. Long text/title/handles fit without replacing the wording
  with ellipses; the spoiler guard and native mobile saving remain intact.
- Broken image decoding now fails into the existing fallback instead of waiting
  indefinitely for a second image error event. Image object URLs are released.

## Native rating correction validation

The user requested the original app rating UI while retaining the new download
layout. The correction restores the existing verdict badge drawing treatment and
loads the native local Manrope font before export. Header fitting accounts for
badge bounds; the poster, author row, body typography and default Story selection
remain as described above.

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
