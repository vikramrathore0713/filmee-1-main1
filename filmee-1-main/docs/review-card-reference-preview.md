# Review card reference preview

Preview branch `preview/review-card-reference` starts from main commit `995d9950c28b5d75d7ed23d51bc30537f0f024b4` (PR #47 merge). The existing canvas export and share sheet still supply dynamic movie data, original poster, rating label, reviewer identity and review wording for Square (1:1), Portrait (4:5), Story (9:16) and Landscape (16:9).

The word wrapping, sentence-boundary truncation and minimum review font sizes are unchanged. Dense reviews use the existing “Read full review on FILMEE” cue; automatic format selection still measures whether Square fits. Long titles use the existing two-line title fitting. The poster/title/metadata/ticket form one header, the logo sits above the poster, and the reviewer and review sit below a thin violet divider. Story keeps its centered poster, logo, title, metadata and ticket.

Poster-derived color is sampled from the decoded image at 32×32 pixels, grouped by hue, desaturated, clamped and placed in two low-opacity radial glows behind the header. The glows fade to the same `#0b0b0d` base before the review. Bright, colorless, unreadable or missing posters use plain near-black. Choices are cached by poster URL, bounded to 128 entries. The original poster pixels and rating ticket styling are unchanged. The export remains near-black even when the app is in light mode.

`review-share-examples/reference-layout/` contains full-resolution PNGs in all four ratios for **The Batman** (warm poster) and **The Matrix** (cool poster), plus two overview contact sheets. The card wording and `@filmeepreview` identity are sample data only. The generator fetches the unmodified TMDB poster images from:

- https://image.tmdb.org/t/p/w780/74xTEgt7R36Fpooo50r9T25onhq.jpg
- https://image.tmdb.org/t/p/w780/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg

Run `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium node scripts/render-review-card-examples.mjs` while Vite runs at `http://127.0.0.1:3000` to regenerate the examples. Use your local Chromium path if different.

Validation: 7 unit checks, 25 desktop Chromium checks, 11 mobile Chromium checks, web typecheck, production build budget and eight generated PNGs passed. Browser checks cover each ratio, two poster hues, consistent background, centered Story header, exact short review wording, bounded long titles, long-review continuation at the existing minimum size, missing/unsuitable posters, cache reuse, and full-resolution downloads from a 390-pixel viewport. A physical iPhone/Safari export was not available in this workspace.
