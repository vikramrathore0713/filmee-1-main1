# Release calendar: complete next year and language coverage

The release calendar defaults to the existing six-month window. Its Calendar period selector also offers the complete next calendar year: **2027, January 1 through December 31**, when viewed in 2026. Returning to a period reuses its complete result for five minutes. Changing periods cancels the previous load and ignores late responses. Retries bypass that period cache.

## Source audit

Both movies and new series come from TMDB Discover through the existing server-side `/api/tmdb` proxy. Movies use `primary_release_date`; new series use `first_air_date`. Dates are worldwide primary dates, not guaranteed local theatrical or streaming release dates. TV discovery describes first series premieres, not later seasons.

The previous implementation fetched only the four most popular pages per media type, across all languages. Language menus filtered those loaded rows; they did not fetch the missing regional-language titles. Consequently a valid Tamil, Telugu, Malayalam or other-language film could disappear simply because its worldwide popularity placed it beyond page four.

Discovery now reads every available page with at most six concurrent requests across movie and TV discovery. There is no language or country allowlist. Windows beyond TMDB's accessible page 500 are divided into smaller date intervals and fully paginated; a single inaccessible date is reported as incomplete coverage. English, Hindi, Tamil, Telugu, Malayalam, Kannada, Marathi, Bengali and any other valid original-language metadata are preserved. Language choices continue to reflect titles present in the selected period and media tab. They describe the original language, not all dubbed versions.

Only complete, valid YYYY-MM-DD dates inside the selected window are displayed. Missing dates, year-only strings, impossible dates, adult titles and invalid IDs are excluded. Entries are deduplicated by media type and TMDB ID and sorted by release date. No dates or films are invented. TMDB is community maintained: a published date may be provisional or a placeholder. This change does not independently verify distributor announcements and cannot include films whose dates are absent from TMDB. BMS interests remain a separate data source and preview.

If some pages or one media source fail, successful rows remain visible with a retry message. An incomplete empty response is shown as unavailable instead of claiming that no releases exist. Complete empty results keep the existing empty state.

## Rendering and interest counts

Calendars render 80 rows initially. Show more releases adds 80 more without refetching catalogue pages. Existing language and media filters work over the complete discovered dataset. Filmee interest counts are requested only for visible movie rows and reused when later filters revisit those movies, avoiding thousands of simultaneous interest lookups.

## Verification

- 24 service/UI tests cover the complete year, December 31, lower-popularity language titles, valid dates, pagination, concurrency, page-500 splitting, partial failures, cancellation, year switching, stale responses, caching, retry, and visible-row interest requests.
- 18 desktop/mobile Chromium fixture checks cover language filtering and the 2027 selector at 320, 360, 393 and 1440 pixels, including December films on source page five, image fallback, cache reuse and absence of horizontal overflow.
- TypeScript, production build and PWA contract checks are run for this preview.
- A live execution on 2026-10-12 returned 924 movies and 119 new series across 49 known original-language codes, including English (391 movies), Hindi (22), Tamil (2), Telugu (15), Malayalam (3), Kannada (5), Bengali (10), Marathi (1) and other languages. It made 53 requests, peaked at six concurrent requests, returned no partial-source warning and covered January 1 through December 31, 2027. Counts and dates remain live source observations rather than bundled production data.
