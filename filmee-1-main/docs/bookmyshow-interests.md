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
(01:30 UTC). The GitHub Actions workflow scans Indian theatrical releases in the
next six calendar months, matches public BMS catalogue titles, and refreshes
verified film observations even if nobody opens their details. GitHub can delay
scheduled jobs; 07:00 IST is the requested start time, not a guaranteed wall-clock
completion. Page reads share the daily cache, and simultaneous lookups are deduplicated.
When the existing `FIREBASE_SERVICE_ACCOUNT_JSON` is available, the server Admin
SDK persists the cache in `bookmyshow_interest_cache`. The Vercel endpoint requires
this persistent store so cold starts preserve the daily refresh boundary. These documents are not
read or written by Firebase clients, so no new client rules are required. The
existing `TMDB_KEY` or `TMDB_API_KEY` supplies movie identity. No BookMyShow login,
private API, cookies or proxy is used.

Source failures back off until the next 07:00 IST boundary and retain a previous
verified observation for at most two days, labelled Last checked. Empty or blocked
lookups render no BMS card. The first daily source failure stops the background
scan before it requests metadata for every film. No source count is shown as zero when
unavailable. Released films stop showing counts even if their cache is fresh.
Movie metadata and FILMEE's own interest mutation and ticket run independently.

Public pages can change, omit films or reject server requests. This discovery
does not guarantee BookMyShow lists every upcoming movie, and a public source
block requires a supported data feed rather than bypassing the block. Live
source fetching must be verified before approving this integration for main.
The initial automated source tests use representative HTML built from observed
public labels, not a downloaded BookMyShow HTML capture.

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
once after migration to version 3; five-day records no longer postpone the daily refresh.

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
The preview workflow also probes ordinary logged-out browser access on a GitHub
runner using its existing TLS trust. It uses no account cookies, stealth settings,
challenge solving or certificate changes. This probe must not be reported as
working scraping unless public pages and verified counts actually load.

Latest source check: ordinary HTTP requests to the public homepage and upcoming
catalogue returned 403, and the prior Vercel preview returned `source_http_403`.
The cloud-browser probe stopped at a certificate error. Automatic approval review
rejected adding its proxy CA to the browser trust database because it would
persistently change a security setting; that trust store was not changed.
The normal GitHub-runner browser probe is the independent source-access check.
Live source access remains required before this feature can be enabled on main.
