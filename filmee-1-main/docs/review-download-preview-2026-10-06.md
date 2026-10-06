# Reference review downloads — 2026-10-06

Preview branch: `preview/fix-undo-repost-profile`. Baseline is the latest reviewed main,
`120e948adcde73937299286296c8332e86d85983`, which merged the approved complete
Profile Activity fix. The same preview branch is reused as requested; all earlier
approved repost, immediate Undo, complete Activity and ticket changes are preserved.

## Download design

- Posters stay at a fixed 9:16 ratio in Square, Story and Wide exports; their height
  no longer stretches to match the review. The title/year and slightly prominent
  native rating remain beside the poster. The reviewer photo and username sit at
  the extreme top-right, opposite the title, with no timestamp text.
- The rounded review highlight fits the rendered text's width and height. Short
  reviews get compact panels; each page of a long review fits its own text. Its
  outline and subtle highlight retain the native rating accent, for both word
  verdicts and star ratings. Decorative quotation marks are removed entirely;
  review text has balanced padding on every side.
- Long 16:9 reviews use numbered 1600×900 PNGs instead of shrinking below a 45px
  body font. Every word stays in order. Each image retains the movie/author/rating
  details, and the last panel fits the remaining text.
- The share sheet lets readers browse all images. Native file sharing sends all
  PNGs in order. Downloading all images uses a ZIP when a native file-save sheet
  is unavailable, avoiding browsers blocking multiple separate downloads. The
  selected image can also be saved individually. ZIP fallback remains available
  on Apple devices that cannot share several PNG files at once.
- The actual Filmee mark and FILMEE wordmark remain beneath the poster at the
  same left alignment and gap in every format, including Square and Story. The
  logo no longer sits at the far canvas bottom in those formats. Unavailable
  reviewer photos use an initial.
- Default dark mode uses Filmee's black/charcoal surfaces. Light mode uses warm
  white surfaces and dark text. Preview and saved PNG follow the selected app
  theme; a theme/format change refreshes the preview and resets to the first page.
- Native verdicts retain Manrope lettering, translucent gradient, colored rail
  and border. Native five-star ratings retain their silhouettes and half fills.
- Story (1080×1920, 9:16) remains the initial selection. Square is 1080×1080;
  Wide is 1600×900. Saved poster priority, complete long titles/handles, paragraphs,
  Story safe areas, spoiler protection, broken-image fallback and object URL
  cleanup are preserved. Square and Story remain single-image exports.

## Latest quotation removal and consistent logo placement validation

This update extends `52b26344c6cad781db8b05bd667dfe6d336cbf2a`, retaining all five
prior unmerged preview commits. Latest main was inspected again at
`120e948adcde73937299286296c8332e86d85983`; main remains unchanged.

- 49 distinct desktop/mobile Chromium checks passed in the combined run and final
  logo recheck; one desktop touch check skipped, with its mobile counterpart passed.
  All 20 export checks passed with the final below-poster logo placement.
  The final sweep passed 19 and one mobile long-text export hit its 30-second
  deadline; its isolated recheck passed in 2.6 seconds with a 60-second deadline
  and no application changes.
  Actual PNG checks cover no decorative quotation marks, balanced visible text
  padding, matching logo alignment/gaps in every format, native rating colors,
  9:16 poster bounds, top-right author, both themes, full wording and readable
  wide pagination. ZIP download, selected-page byte equality, native multi-file
  saving/sharing, cancellation, half-stars and broken-photo fallback passed.
- 45 fixture cases produced 60 PNGs including continuation pages. Bounds, complete
  wording, titles/handles and Story safe areas passed. The reported Drishyam title,
  handle and review text were added as a synthetic layout fixture; artwork remains
  test artwork. Final Square, Story and Wide exports were visually inspected.
- TypeScript, production/PWA build, whitespace and bundle budget checks passed;
  entry remains 93.1 KB gzip. The 69 unit/component tests below passed on the prior
  pagination preview; they were not rerun for this scoped canvas-spacing change.
- Safari and direct hosted browser verification remain unavailable under the
  runtime constraints recorded below. Vercel readiness is checked for this exact
  commit before providing the preview URL.

## Earlier poster, author, compact highlight and wide pagination validation

This update is a new commit on top of `7bc6e47fd3e93d0c57bef30df73bb505c5735a37`,
retaining all four earlier unmerged preview commits. Latest main was checked again
at `120e948adcde73937299286296c8332e86d85983` and remains unchanged.

- 69 focused unit/component tests passed in seven files, including a ZIP check
  against the standard CRC-32 reference value, UTF-8 filenames, image contents
  and central-directory offsets.
- 61 desktop/mobile Chromium checks passed; one desktop-only touch check skipped,
  with its mobile counterpart passed. Coverage includes exact 9:16 poster bounds,
  top-right photo/handle positioning, compact short-review panels, all native
  rating accents, both themes and every format, full ordered long-review wording
  at readable wide font sizes, numbered PNG dimensions, actual ZIP download,
  selected-page saving, native multi-file save/share and cancellation recovery.
  Existing font/artwork, broken-photo fallback, preview/saved theme, modal safe
  areas, star interactions and Home scroll-return checks also passed.
- The final single-page save check verifies downloaded bytes match the selected
  preview. Actual ZIP artifacts contain every numbered PNG at 1600×900.
- The fixture renderer exercised 42 review/format cases and produced 61 PNGs,
  including all continuation pages. Bounds, complete wording, title/handle presence
  and Story safe-area checks passed. Wide, Square and short-review samples were
  visually inspected.
- TypeScript, production/PWA build, bundle budget and whitespace checks passed.
  Final entry bundle: 93.1 KB gzip, with 68 JavaScript chunks.
- WebKit checks could not launch because the installed browser binary is missing.
  Installing it was attempted but the browser download failed under the runtime's
  network policy. Native iPhone actions were emulated in Chromium; this is not a
  physical Safari/installed-PWA verification. Direct hosted browser verification
  is also unavailable under the workspace's Vercel network policy. Deployment
  readiness is checked against the exact commit's Vercel GitHub status.

## Earlier tall-poster reference validation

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
loads the native local Manrope font before export. That earlier layout used a
compact poster header; subsequent layout updates retain the native rating
rendering and default Story selection.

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
