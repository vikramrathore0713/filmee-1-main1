# Release calendar: complete next year for seven languages

The release calendar defaults to the existing six-month window. Its Calendar period selector also offers the complete next calendar year: **2027, January 1 through December 31**, when viewed in 2026. Returning to a period reuses its complete result for five minutes. Changing periods cancels the previous load and ignores late responses. Retries bypass that period cache.

## Source audit

Both movies and new series come from TMDB Discover through the existing server-side `/api/tmdb` proxy. Movies use `primary_release_date`; new series use `first_air_date`. Dates are worldwide primary dates, not guaranteed local theatrical or streaming release dates. TV discovery describes first series premieres, not later seasons.

The previous implementation fetched only the four most popular pages per media type, across all languages. Language menus filtered those loaded rows; they did not fetch the missing regional-language titles. Consequently a valid Tamil, Telugu, Malayalam or other-language film could disappear simply because its worldwide popularity placed it beyond page four.

Discovery now reads every available page with at most six concurrent requests across movie and TV discovery. It is restricted to the user's seven requested original languages: **Hindi, Tamil, Telugu, Kannada, Malayalam, English and Punjabi** (`hi`, `ta`, `te`, `kn`, `ml`, `en`, `pa`). Both Discover queries use TMDB's pipe-separated OR filter; response normalization and the dialog also reject other or unknown languages. Windows beyond TMDB's accessible page 500 are divided into smaller date intervals and fully paginated; a single inaccessible date is reported as incomplete coverage. Language choices continue to reflect titles present in the selected period and media tab. They describe the original language, not all dubbed versions.

Only complete, valid YYYY-MM-DD dates inside the selected window are displayed. Missing dates, year-only strings, impossible dates, adult titles and invalid IDs are excluded. Entries are deduplicated by media type and TMDB ID and sorted by release date. No dates or films are invented. TMDB is community maintained: a published date may be provisional or a placeholder. This change does not independently verify distributor announcements and cannot include films whose dates are absent from TMDB. BMS interests remain a separate data source and preview.

If some pages or one media source fail, successful rows remain visible with a retry message. An incomplete empty response is shown as unavailable instead of claiming that no releases exist. Complete empty results keep the existing empty state.

## Rendering and interest counts

Calendars render 80 rows initially. Show more releases adds 80 more without refetching catalogue pages. Existing language and media filters work over the complete discovered dataset. Filmee interest counts are requested only for visible movie rows and reused when later filters revisit those movies, avoiding thousands of simultaneous interest lookups.

## Verification

- 24 service/UI tests cover the complete year, December 31, lower-popularity requested-language titles, source/response language restrictions, valid dates, pagination, concurrency, page-500 splitting, partial failures, cancellation, year switching, stale responses, caching, retry, and visible-row interest requests.
- 18 desktop/mobile Chromium fixture checks cover language filtering and the 2027 selector at 320, 360, 393 and 1440 pixels, including December films on source page five, image fallback, cache reuse and absence of horizontal overflow.
- TypeScript, production build and PWA contract checks are run for this preview.
- A live execution on 2026-10-12 returned 439 movies and 42 new series across exactly the seven requested original languages: English (391 movies), Hindi (22), Tamil (2), Telugu (15), Malayalam (3), Kannada (5) and Punjabi (1). It made 25 requests, peaked at five concurrent requests, returned no partial-source warning and covered January 1 through December 31, 2027. Lower 2027 Tamil/Malayalam counts reflect TMDB's currently published dates; this feature does not invent dates for films still marked TBA. Counts and dates remain live source observations rather than bundled production data.
