# Upcoming-film tracking and detailed advance reports

Upcoming films use the existing Sacnilk fetcher, authenticated hourly import job,
Box Office API, movie mapping and last-good-data fallback. There is no new provider,
browser scraper, dependency, Firebase rule or authentication path. The existing
2026 language catalogues and released-film layout are retained.

The importer discovers booking-open upcoming films from Sacnilk's existing advance
index, refreshes known trackers, and reads each film's overall advance report and
linked day reports. Identity, release date, source host, report period, column
labels, units and duplicate rows are checked before accepting observations.
Client-rendered trackers without a readable show-date table can use their verified
overall report. A failed or changed report retains the last verified details.

Bounded source reads use the existing 25-second deadline. Batches of up to 12 film
trackers and seven linked day reports rotate hourly so later entries are not
permanently excluded. Full reports live in separate
`box_office_advance_reports/<source-id>` documents; catalogues carry only headline
and language/format observations. The existing safe Firestore document budget is
checked before commit. Public reads do not create these report documents.

Jailer 2 appears in Hindi, Tamil and Telugu. Each language filter shows that
version's gross, tickets and shows, including all its reported formats. The detail
opens in that language and also offers All languages. Missing language figures
are unavailable, never the combined total. Active upcoming films appear before
released films, ordered by nearest release date, on the initial catalogue page.

The detail uses existing FILMEE colours, cards and controls to organize:

- Overall and individual show-date reports.
- Language and format figures, tickets, shows and average ticket price.
- Language-specific city breakdowns with search and expandable rows.
- States, show times, fill bands and all show dates in separate expandable sections.
- Including/excluding cinema-blocked seats where that observation is published.
- Actual observation times, publication times and delayed-refresh notices.

State/time/availability sections explicitly say All languages: the supplied source
does not publish those sections separately for every language. Its city tables
publish top cities plus Others aggregates. Those aggregates are preserved; the
app does not invent the names or individual amounts of grouped cities. The supplied
report includes a Hindi format but no Hindi city table, which is clearly labelled
unpublished. Format ticket counts can be rounded; the explicit published overall
total takes precedence over summed rounded rows. Tables are alternate views of
the same sales, never additional amounts to add to the grand total.

The verified fallback records the 11 October overall report published at 8:20 PM
IST, with observations as of 7:50 PM: 9.53 cr, 517,000 tickets, 5,758 shows, 650
cinemas and 219 cities. The blocked-seat-excluded total is 8.19 cr. It includes the
separate Day 1 and Day 2 reports and their individual observation times. The source's
legacy `2025` URL suffix is not used as a release-year assertion. Its actual release
date is 15 October 2026; the existing TMDB match and poster are preserved.

Once a released-film collection row arrives, the existing entry and record keys
are retained and its catalogue/detail adopt the regular collection view. Newly
released entries get priority in the existing rotating detail refresher. Worldwide,
India and daily collections come from verified collection observations, never
advance grosses. If collection figures have not arrived yet, verified bookings
remain visible rather than creating zero collections.

Box Office keeps the existing top, side and bottom safe-area layout. Catalogue
search, language selection and report controls use at least 16px text to avoid
Safari focus zoom. Report selectors stack on phones so their labels remain
readable. The page stays in scrollable document flow rather than a fixed-height
surface when the keyboard reduces the viewport.

Verification: 73 source/catalogue checks and 18 cache/opening checks pass. 49 desktop
and mobile Chromium checks cover per-language catalogues, all report sections,
city filtering, day selection, blocked seats, missing observations, delayed refresh,
release handoff, existing collection navigation, 320px layouts, both themes and
reduced motion. Seven safe-area cases also cover 320–430px phones, landscape side
insets, larger text, ordinary browser mode, fully expanded advance reports and
a simulated keyboard viewport/dismissal. Headers remain tappable and the footer
clears navigation. Screenshots are captured and inspected. TypeScript, production
build and PWA build contract pass; the repository has no lint script.

The parser fixtures are semantic reconstructions of the verified source tables,
not raw HTML captures. Browser tests use the application's actual components and
local API; external artwork requests are blocked in fixtures. This workspace
restricts direct Sacnilk HTTP requests. A direct live import and physical iPhone
Safari/installed-PWA checks remain to be verified. Main remains unchanged until
this preview is approved.
