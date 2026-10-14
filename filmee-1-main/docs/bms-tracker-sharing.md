# BMS tracker image sharing

`Share tracker` opens Filmee's native share preview for guests and members. The
PNG is generated at **1080 × 1080** from the current stored tracker snapshot,
with the selected Today / 7 days / Total ranking. It exports the full top-five
eligible ranking even if the page's local search is filtering the visible list.
Movie cards, rankings, eligibility and the backend refresh schedule are intact.

The snapshot is frozen when the preview opens. Source figures are never fetched
or scraped for image generation. The public link always uses
`https://www.filmeeweb.com/bms-tracker` with the selected ranking query parameter,
including when generating on a Vercel preview.

## Reused review sharing components

- `utils/reviewShareCard.ts`: `loadShareFonts`, `loadImage`, `loadFirstImage` and
  `REVIEW_SHARE_FORMATS.square`. These keep the existing CORS Blob loading,
  decoded-image/Safari fallback, image timeout/byte limit and Manrope font wait.
- `utils/reviewShareLayout.ts`: existing `drawBrand` and `wrapReviewShareText`.
  Branding uses **`public/filmee-mark.svg`**, the current overlapping purple and
  white logo, with Filmee's existing review-share wordmark rendering. The legacy
  clapperboard PNG is not used. The tracker never draws a substitute logo.
- `utils/imageShareActions.ts`: the existing review sheet's Blob/anchor download
  and Apple-mobile detection were extracted verbatim and reused. The tracker
  adds prepared-file native sharing and mixed-payload capability checks.
- `components/ui.tsx` Modal / ModalContent / Button and `review-share.css`: same
  preview, scroll locking, focus return, safe-area sizing and fixed controls as
  review sharing. No new sharing framework, backend service or image library.

The existing review share behavior is preserved. Its only changes are imports
for the extracted download/device helpers and exports for its existing image,
font and brand utilities.

## Infographic and reliability

The canvas has a near-black editorial treatment, a restrained purple atmosphere,
real 2:3 posters, Indian number formatting, mint daily gains and lavender weekly
gains. Actual missing history remains a dash and recorded zero remains +0.
Header date/time is the **current save/share tap time**, rendered in IST and
labelled FILMEE EXPORT. It is never the data-refresh or upstream publication
clock. The page separately displays the actual successful data-refresh time. A saved/stale snapshot is labelled.

Every image and the font loads before exporting. Poster and official-logo
failures produce a retryable error and keep Copy link available rather than
exporting broken or invented artwork. A measured title that cannot fit at the
readable minimum also produces an explicit error instead of clipping.

Artwork/layout preparation is cached by the entire snapshot/ranking, including
in-flight requests, with a maximum of six canvases. Each save/share tap copies
the prepared canvas, stamps the current time and synchronously encodes its PNG
before invoking native sharing. No image or font request occurs after the tap,
so iOS user activation is preserved. Opening a cached preview cannot reuse an
old export time. The PNG filename uses the export date in IST. Title/date blocks
use measured ink bounds, a 10px gap and at least 8px row padding to keep wrapped
titles and release dates separate without clipping. Object URLs are
released when the preview closes; temporary download URLs are released later.

## Platform behavior

- iOS Safari: artwork/fonts are ready before the tap; synchronous timestamp stamping and PNG encoding preserve user activation.
  Download uses the existing file-only native Save Image sheet when supported.
- Android / supporting desktop browsers: native sharing receives the PNG, text
  and production tracker URL. If mixed payloads are unsupported, it sends the
  image alone and leaves Copy link available.
- Without native file sharing: Share/Download uses the existing PNG download
  flow; the user can attach it to X, Instagram, WhatsApp or another app.
- Share-sheet completion does not prove that a destination retained the text or
  URL. The UI says the image was sent to the share sheet, and explicitly offers
  a separate link copy. There is no X intent pretending to attach a local image.
- Real OS share sheets/destination delivery require a physical device; browser
  tests verify the Safari engine, prepared-file payload, rendering and fallback
  logic, including cancellation and generation errors.

## Landing entry

Only the landing flame is 26px with a layered lavender glow and a softly moving
inner flame. Its tap target remains 44px. Home remains a static 20px icon matching
its other controls. Reduced-motion preferences disable the flame animations.

## Changed existing files

`pages/BmsTracker.tsx`, `components/ReviewShareSheet.tsx`,
`utils/reviewShareCard.ts`, `utils/reviewShareLayout.ts`,
`src/styles/bms-tracker-entry.css`, and `tests/e2e/bms-tracker.spec.ts`.

New files: `components/BmsTrackerShareSheet.tsx`, `utils/bmsTrackerShareCard.ts`,
`utils/imageShareActions.ts`, this document, and targeted sharing tests/fixtures.
