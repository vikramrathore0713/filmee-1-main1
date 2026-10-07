# Review card reference preview

Preview branch `preview/review-card-reference` starts from main commit `995d9950c28b5d75d7ed23d51bc30537f0f024b4` (PR #47 merge). The existing canvas export and share sheet still supply dynamic movie data, original poster, rating label, reviewer identity and review wording for Square (1:1), Portrait (4:5), Story (9:16) and Landscape (16:9).

Dense reviews retain the existing “Read full review on FILMEE” cue; automatic format selection still measures whether Square fits. Long titles use the existing two-line title fitting. Intentional paragraph breaks use a compact reference-matched gap while preserving every word. The poster/title/metadata/ticket form one header, the logo sits above the poster, and the reviewer and review sit below a thin violet divider. Story keeps its centered poster, logo, title, metadata and ticket.

Poster-derived color is sampled from the decoded image at 32×32 pixels, grouped by hue, bounded for contrast, and placed in a fixed atmospheric wash behind the header. A heavily blurred, darkened copy contributes only unrecognizable color variation beneath that wash; the visible poster remains the original art. The treatment fades to the same `#0b0b0d` base before the review. Bright, colorless, unreadable or missing posters use plain near-black. Choices are cached by poster URL, bounded to 128 entries. The cyan rating ticket and near-black export remain the same in either app theme.

The supplied square reference is now the dimensional source of truth. At 1080×1080, the normal Lanterns composition places a 380×498 poster at `(68, 123)`, sets the title at 87 px and the review at 39 px, centers both `TV Series • 2026` and the cyan ticket beneath the title, places the ticket at `y=388`, and sets the divider at `y=655`. The poster frame uses the same 0.763 aspect across ratios; dynamic density can still reduce the other formats for exceptionally long reviews.

`review-share-examples/reference-layout/` contains full-resolution PNGs in all four ratios for **The Batman** (warm poster) and **The Matrix** (cool poster), plus two overview contact sheets. The card wording and `@filmeepreview` identity are sample data only. The generator fetches the unmodified TMDB poster images from:

- https://image.tmdb.org/t/p/w780/74xTEgt7R36Fpooo50r9T25onhq.jpg
- https://image.tmdb.org/t/p/w780/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg

Run `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium node scripts/render-review-card-examples.mjs` while Vite runs at `http://127.0.0.1:3000` to regenerate the examples. Use your local Chromium path if different.

`review-share-examples/lanterns-reference/` contains the revised Lanterns Square, Portrait, Story and Landscape exports, an overview sheet, and a same-size target/revised Square comparison. `scripts/render-lanterns-reference.mjs` accepts local poster and avatar paths to reproduce those exports without adding the supplied source images to product code. The production renderer continues to use each review's actual poster, identity and wording.

Validation after the Lanterns revision: 7 focused unit checks, 15 desktop Chromium checks, 15 mobile Chromium checks, web typecheck, production build budget and the six Lanterns review artifacts passed. The broader unit suite passed 842 of 843 checks; its unrelated native-Node leaderboard check was blocked because this sandbox rejects the test's child-process spawn with `EPERM`. Browser checks cover each ratio, two poster hues, centered metadata and rating, exact review wording, bounded long titles, long-review continuation, missing/unsuitable posters, cache reuse, and full-resolution downloads from a 390-pixel viewport. A physical iPhone/Safari export was not available in this workspace.
