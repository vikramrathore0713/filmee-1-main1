# Review card alignment and contrast preview

Branch `preview/review-card-alignment-contrast` starts from latest main `01c0b8d4f3727de2275849971d1368550b595e74`, the PR #48 merge introducing the Filmee reference design. This revision corrects title alignment, browser-dependent background artwork, and rating contrast while retaining that design's poster, branding, divider, and review proportions.

Every title line, the media/year metadata, and the rating share the center of the header column. Short titles keep their approved scale; longer titles use balanced word boundaries over two lines at approximately 82% of the starting font size, with further fitting in two-pixel steps. The complete title/metadata/rating group is positioned using its measured height, so wrapping does not push the ticket toward the divider. The existing extreme-title ellipsis and dense-review continuation remain available.

The background uses only bounded poster-derived colors in fixed linear and radial gradients. No poster pixels are drawn behind the header, and canvas filter support is no longer required. Each ticket has an opaque near-black interior beneath its restrained native-color tint, a stronger accent outline, unchanged rating colors, and brighter empty-star outlines. Metadata, verdict, and branding measurements explicitly reset letter spacing to match their painted text.

`review-share-examples/alignment-contrast/` contains five revised square exports for the supplied Drishyam, Don't Trouble, Lanterns, Bethlehem, and Digger cases, plus an overview and four-ratio contact sheets for Drishyam and Lanterns. These are QA samples reconstructed with artwork/avatar crops from the supplied exports; review records and production artwork loading are not changed. The renderer also creates native-size Portrait, Story, and Landscape PNGs in a temporary directory.

Reproduce the visual cases while Vite runs on port 3000:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium node scripts/render-review-header-regressions.mjs /path/to/supplied/exports
```

The input directory must contain `1-Photo-1.jpg` through `5-Photo-5.jpg` in the supplied order. ImageMagick is used only to extract those existing artwork/avatar pixels for QA.

Validation: 7 focused unit tests, 36 desktop/mobile Chromium browser checks across the reference, download, responsive, and header suites, TypeScript, production/PWA build budget, and `git diff --check` passed. The new checks exercise all five titles and every ratio, both rating modes, absence of enlarged background artwork even with canvas filters disabled, poster-independent ticket interiors, text contrast above 7:1 and empty-star stroke contrast above 4.5:1 against those interiors. All 20 generated visual samples fit their full text. WebKit could not be installed because the enforced network policy denies the Playwright browser download domains; Safari/WebKit execution remains unverified.
