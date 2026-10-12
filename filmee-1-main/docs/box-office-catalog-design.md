# Box Office catalogue presentation

The catalogue uses the compact version selected in the latest reference: a sans-serif heading with a lavender year, search and language controls on one row, soft rounded cards, and source artwork beside the title and figures. Advance booking cards place the ticket count at the right of a divided footer. Released-film cards place India net below worldwide gross in the text column. Long titles wrap fully and increase card height naturally.

Both Box Office screens share the existing Manrope header treatment. Native language selection, search, pagination, detail links, language retention on return, loading, retry, saved/offline figures, source timestamps and bottom navigation continue working. The catalogue heading retains the accessible Go back action with a visible keyboard focus outline. Missing artwork uses the existing film icon. A narrow container with enlarged text stacks the poster above the copy so titles remain readable.

Production figures and artwork remain dynamic. The catalogue presentation preserves the existing calculations and parsing. Sample reference figures and missing posters exist only in the visual test fixture. The previously merged detail UI and advance parser repair remain in the base commit. This preview also includes the [stored-read outage repair](advance-booking-storage-fallback.md), which keeps live advance reports available when Firestore reads fail.

Actual React mobile screenshots were inspected and refined against the supplied references. At a 390px viewport the cards are 358px wide. Scaling the original 950px reference card to that width gives the following measured comparison:

| Dimension | Reference scaled to 358px | Rendered |
| --- | ---: | ---: |
| Advance card height | 202.32px | 202.69px |
| Released card minimum height | 145.08px | 146.92px |
| Poster width | 81.40px | 81.89px |
| Poster height | 123.23px | 122.83px |
| Card inset | 11.31px | 11.19px |
| Card radius | 18.09px | 18.40px |

The selected compact screenshot is the final standard-size target. Verification also covers 320, 375 and 430px widths, dark/light themes, long titles, enlarged text, safe areas, landscape and reduced motion. The fixture loads the same local font as production and uses an absolute module URL so browser reloads remain reliable after Vite adds a timestamp query.

Validation:

- 24 focused presentation, opening and cache unit checks passed.
- 14 new desktop/mobile catalogue scenarios passed, including targeted reruns after correcting fractional text measurements and refining larger-text layout.
- 88 existing desktop/mobile opening, Box Office, detailed booking and advance-report scenarios passed across the suite run and targeted reload/offline/empty-state reruns after fixing the fixture module URL.
- Seven mobile safe-area scenarios passed across the suite run and a targeted ordinary-browser rerun after fixture editing had caused a development reload.
- Web TypeScript, production/PWA build and `git diff --check` passed.

Screenshots use Chromium device emulation and controlled test data. Physical iPhone Safari has not been tested.

![Selected compact catalogue at 390px](box-office-catalog-preview/catalog-dark-390.png)

![Light theme at 430px](box-office-catalog-preview/catalog-light-430.png)

![Enlarged text at 320px](box-office-catalog-preview/catalog-larger-text-320.png)
