# Attachment image quality

Home rendered dialog photos inside `.home-chapter-media`, a fixed 16:9 frame, with `object-cover`. A 4:3 original therefore lost its upper/lower edges. The other feed used a fixed 4:3 frame. Both feeds now render photos with natural width/height proportions and `object-contain`; videos keep their existing 16:9 frames. Detail/composer already showed full photos. Poster designs are unaffected.

The uploader formerly capped post photos at 160,000 bytes and 1280 pixels, then reduced both dimensions (×0.8 per attempt) and quality (down to 0.45) on each failed attempt. WebKit versions that cannot encode WebP silently return PNG, making quality adjustments ineffective and forcing especially severe downscaling. The media endpoint sends stored bytes without another resize: detail was lost at upload.

Post upload policy:

- Keep suitable JPEG/PNG/WebP originals byte for byte, up to a 2560-pixel longest edge and 2,560,000 bytes.
- Otherwise encode directly from the original bitmap at 2560 pixels and quality 0.92, then 0.86 at the same resolution. Only if necessary, try 2048 pixels with those quality levels. Never reduce a post to a thumbnail or use quality below 0.86 to hide a storage failure.
- Detect unsupported WebP encoding and use JPEG for opaque photos. Transparent photos retain alpha through WebP/PNG. Animated GIF input continues to become a still image, as before.
- If the bounded HD budget cannot be met, show an actionable error and keep the draft rather than silently posting a degraded image. Inputs remain capped at 10 MiB. Avatars retain their 512-pixel/90,000-byte budget.

Detailed images are split into at most 16 pieces of 160,000 bytes. Each piece uses exactly the existing immutable `media` schema, UID ownership, and deployed 220,000-character base64 ceiling. All pieces are committed atomically. No rules deployment, paid Storage service, or billing change is required. Account deletion already removes all media owned by that UID; the emulator regression verifies multipart cleanup and rejected-batch atomicity.

Media cleanup reads at most eight documents per page, bounding encoded bytes below 1.8 MB. Other collections keep their existing 100-document pages. The maximum-size emulator check writes and removes all 16 full-size pieces; the old shared 100-document page produced an oversized read failure in that check.

The URL names the first UUID and optionally the ordered remaining UUIDs. Delivery validates the count, UUIDs, uniqueness, MIME, common owner, post kind, canonical base64, total byte budget, and assembled image signature. A missing/invalid piece fails the whole response with no caching. Existing single-document URLs keep working. The five-minute CDN policy stays intact. Worst-case storage/API reads grow to 16 media documents per photo; most smaller photos use fewer pieces. Response bytes stay below Vercel's response-size limit.

Verification covers exact original-byte preservation, encode resolution/quality floors, WebKit JPEG fallback and transparency, authorization changes, atomic upload failure, old/HD delivery, invalid part lists, mixed ownership/MIME/kind, missing parts, real Firestore rules/cleanup, and full 4:3/portrait/square/wide layouts. Browser checks use real browser encoders with synthetic photos and local mocked write capture. Linux WebKit is not a physical iPhone/PWA test. Previously compressed stored images cannot regain the lost detail; reupload the original to replace them.

Checks passed: 41 focused unit tests, 18 browser checks across desktop Chromium/mobile Chromium/Linux WebKit, Spark rules/atomicity/owner-cleanup emulator checks, TypeScript, production/PWA build, and build budget. The detailed 2400×1800 texture fixture must retain a longest edge of at least 2048 pixels, the exact 4:3 ratio, and sampled RGB root-mean-square error below 12/255 against the source at the stored resolution. Standalone Node cleanup tests use an explicit `.ts` import for their shared comment helper.
