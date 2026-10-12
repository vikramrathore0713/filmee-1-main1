# BookMyShow interest on movie details

Movie detail pages request this separate public-source section only for films
with a confirmed release date within the next six calendar months. The section
sits immediately below Movie details. TV, already released, undated and more
distant releases do not request it.

`GET /api/bookmyshow-interests?movie=<TMDB ID>` verifies the film using the existing
server TMDB key, then discovers public BookMyShow listings from six regional
upcoming and bookable catalogues. Booking can open before release, so a film
that moves into a bookable catalogue remains eligible. Counts are accepted only
when the detail page's title,
release date, director and at least two cast members corroborate the same film.
Separate event IDs keep separate counts; they are never summed. Published
abbreviations and `+` signs are preserved rather than converted to exact totals.
Only languages explicitly visible in the film's header are shown.

The server refreshes counts and discovery at the daily 07:00 Asia/Kolkata boundary
(01:30 UTC). The GitHub Actions workflow scans worldwide primary release dates in
the next six calendar months, using the same discovery date field as Popular's
Upcoming tab. It matches public BMS catalogue titles and refreshes
verified film observations even if nobody opens their details. GitHub can delay
scheduled jobs; 07:00 IST is the requested start time, not a guaranteed wall-clock
completion. Page reads share the daily cache, and simultaneous lookups are deduplicated.
When the existing `FIREBASE_SERVICE_ACCOUNT_JSON` is available, the server Admin
SDK persists the cache in `bookmyshow_interest_cache`. The Vercel endpoint requires
this persistent store so cold starts preserve the daily refresh boundary. These documents are not
read or written by Firebase clients, so no new client rules are required. The
existing `TMDB_KEY` or `TMDB_API_KEY` supplies movie identity. No BookMyShow login,
private API or account cookies are used.

Source failures back off until the next 07:00 IST boundary and retain a previous
verified observation for at most two days, labelled Last checked. Empty or blocked
lookups render no BMS card. The first daily source failure stops the background
scan before it requests metadata for every film. No source count is shown as zero when
unavailable. Released films stop showing counts even if their cache is fresh.
Movie metadata and FILMEE's own interest mutation and ticket run independently.

Public pages can change, omit films or reject server requests. When a direct
read returns 403 or 429, the importer requests fresh HTML through Firecrawl’s
basic extraction route. Requests use `maxAge: 0` and `proxy: basic`, and accept
only a successful outer response, source page status 200, the exact requested
BMS source URL, the basic route and bounded HTML. A final canonical movie slug is
accepted only when the city and event ID remain unchanged. Catalogue redirects,
other event IDs and unrelated URLs are rejected. The existing title/date/director/cast
verification still runs on the extracted page. The published count is never
accepted from a search snippet or an unverified provider JSON field.

Catalogue extraction scrolls eight times using ordinary browser actions to load
later releases beyond the initial 16 cards. Parsing retains all discovered events
up to a defensive 1,000-event bound and fails explicitly above it. It does not
silently truncate at the old 150-card limit. All film counts still require a
verified release within six months. No India-release-record or language filter
excludes English, Hindi, Tamil, Telugu, Malayalam or other BMS-listed films.
TLS verification is enabled explicitly on the extraction request.

The provider currently supports initial requests without an API key. Optional
`FIRECRAWL_API_KEY` can raise account-specific limits and stays server-side. Provider
credits, limits and availability remain external dependencies. Failed extraction
returns controlled error codes and preserves the daily backoff and bounded old
observations. No paid plan, external account or Vercel secret was created.

Regression tests include filtered actual BMS HTML captured from a fresh basic
extraction, retaining factual header, language and credit markup while omitting
plot text, advertising and unrelated content. Other source fixtures remain
representative tests; fixture successes are not live deployment verification.

The endpoint includes a safe `reason` code when it cannot return counts. Reasons
distinguish missing configuration (`server_tmdb_missing`,
`server_persistent_cache_missing`, `server_persistent_cache_invalid`,
`server_cache_read_failed`, `server_cache_write_failed`), source HTTP responses (`source_http_403`),
unlisted films (`source_movie_not_listed`) and failed source verification
(`source_credits_unverified`, `source_count_unrecognized`). Server warnings use
only these controlled codes; upstream error messages and API-key URLs are never
returned or logged. They do not appear in the movie page UI.

Discovery version 2 corrects the source URL slug fallback and checks bookable
lists as well as upcoming lists. Old empty or failed cache entries are retried
once after migration to version 5, which adds the working extraction route and
same-event canonical slug handling;
five-day records and earlier refused-source backoff cannot postpone that migration.

Checks:

```sh
npx vitest run --config vitest.bookmyshow.config.ts
npm test -- tests/bookmyshow-interests.test.tsx tests/movie-interest-button.test.tsx
npm run typecheck
npm run build:verify
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npx playwright test tests/e2e/bookmyshow-interests.spec.ts --project=mobile-chromium --project=desktop-chromium
```

The scheduled endpoint uses a short-lived GitHub Actions OIDC identity scoped to
this repository, exact workflow, audience and main/preview refs. No new secret is
required. The daily schedule activates only after approval and merge into main.
An optional manual workflow input probes ordinary logged-out browser access on a
GitHub runner using its existing TLS trust. It is a diagnostic of the direct route
and does not run as a prerequisite for the working extracted-source refresh. It uses no account cookies, stealth settings,
challenge solving or certificate changes. This probe must not be reported as
working scraping unless public pages and verified counts actually load.

Live verification on 12 October 2026: fresh basic extraction returned source HTTP
200 for BMS detail and upcoming catalogue pages. The complete service verified
Jailer 2 at `223K+` for the Tamil/Telugu event and `146K+` for its separate Hindi
event against live TMDB metadata, with no lookup failures. These are source
observations, not production constants. Direct HTTP and ordinary Chromium
remain Cloudflare-blocked; the working route is the extracted public source.

Visible pages revalidate at the 7am boundary, periodically read the saved result
while a background job finishes, and remove counts at India midnight on release
day. Navigation and document-visibility recovery keep the existing cancellation
behavior. Final deployed API and scheduled-job readbacks are recorded in PR #77.
