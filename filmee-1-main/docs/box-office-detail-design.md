# Box Office detail presentation

The detail page follows the supplied hero, city ranking and booking-control references at phone proportions. Dynamic artwork and identity sit above the gross figure and three equal statistic tiles. The four leading named cities show actual occupancy bars, with search and every published row available through View all. City/state locations remain in expanded rows. Grouped Others figures remain available without a misleading individual-city rank.

Language and show-date controls remain native selects with 16px text and 44px targets. The blocked-seat option uses the existing managed dialog primitive with an opt-in bottom-sheet presentation, focus restoration, Escape dismissal and reduced-motion support. Existing modal callers keep their default presentation.

All source figures remain accessible: exact ticket totals, gross, shows, sold-out shows, occupancy, average ticket prices, show shares, states, show times, availability bands, show dates and verification timestamps. Language-specific ticket/gross/show selection keeps the existing calculation. Cinemas are explicitly labelled as all-language coverage when selecting a language. Missing observations remain unavailable. Released films use the same visual surfaces with the original totals, daily rows, percentage changes, estimates and expandable advance history. The latest reported day repeats an existing observation; it does not introduce a new total or freshness claim.

No API, backend, database, service, hook, source snapshot, calculation, refresh schedule, dependency, route or navigation implementation changed. Catalogue styling remains unchanged. Source artwork is used dynamically rather than replacing it with the reference's sample poster.

Verification covers dark/light themes at 320, 375, 390, 430 and 1440px; long titles and large figures; real-occupancy bar values; retained filters; expanded details; stale/missing/loading states; released-film navigation; safe areas; larger text; keyboard focus; Escape and reduced motion. Screenshots were captured from the actual React page and visually reviewed against the references. Chromium device emulation is used; physical iPhone Safari remains a manual check.

Checks passed:

- 25 presentation, cache, dialog-history and scroll-lock unit checks.
- 73 existing source/catalogue checks using `npm run test:box-office`.
- 77 desktop/mobile Chromium cases across the detail-design, advance-report, Box Office and safe-area suites. Seven desktop safe-area cases intentionally skip; failed fixture locators/scroll amounts were corrected and those cases passed on targeted reruns.
- Web TypeScript, production build, PWA build contract and `git diff --check`.
- The diff contains no backend, service, hook, data, dependency or deployment configuration changes.

The 390px screenshots use the isolated local API fixture and the existing source artwork:

![Advance booking hero](box-office-detail-preview/advance-hero-390.png)

![Top cities](box-office-detail-preview/top-cities-390.png)

![Booking filter sheet](box-office-detail-preview/booking-filters-390.png)
