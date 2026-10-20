# BookMyShow interest on movie details

Movie detail pages request this separate public-source section only for films
with a recorded release date within the next six calendar months, whose original
language is Hindi, Tamil, Telugu, Kannada, Malayalam, English or Punjabi. The section
sits below the top Movie actions row, where Filmee interest and prediction use
equal-width pill buttons. Filmee's count appears inline as Interested · count;
the borderless BMS count and chevron link to the verified listing. Separate
events retain separate rows with language labels; stale counts show Last checked.
Fresh observation details remain available in the link tooltip. TV, already released, undated and more
distant releases do not request it.

`GET /api/bookmyshow-interests?movie=<TMDB ID>` verifies the film using the existing
server TMDB key, then discovers public BookMyShow listings from seven regional
upcoming and bookable catalogues. Booking can open before release, so a film
that moves into a bookable catalogue remains eligible. Counts are accepted only
when the detail page's title,
release date, director and at least two cast members corroborate the same film.
Separate event IDs keep separate counts; they are never summed. Published
abbreviations and `+` signs are preserved rather than converted to exact totals.
Only languages explicitly visible in the film's header are shown.
Similarly named catalogue candidates that fail identity verification are excluded;
they do not mark a separately verified event as delayed. Actual fetch or count
failures still retain recent verified observations. Movie lookup version 8
rechecks earlier cached date-mismatch results, including Ramayana, while retaining
the independently warmed version 7 regional catalogue caches.

The server refreshes counts and discovery at the shared twice-daily 10 AM / 10 PM fixed EST (UTC-5) boundary
(15:00 / 03:00 UTC, year-round). The GitHub Actions workflow scans worldwide primary release dates in
the next six calendar months, using the same discovery date field as Popular's
Upcoming tab. It matches public BMS catalogue titles and refreshes
verified film observations even if nobody opens their details. GitHub can delay
scheduled jobs; 10 AM / 10 PM EST are the requested start times, not a guaranteed wall-clock
completion. Page reads share the shared 12-hour cache, and simultaneous lookups are deduplicated.
When the existing `FIREBASE_SERVICE_ACCOUNT_JSON` is available, the server Admin
SDK persists the cache in `bookmyshow_interest_cache`. The Vercel endpoint requires
this persistent store so cold starts preserve the shared 12-hour refresh boundary. These documents are not
read or written by Firebase clients, so no new client rules are required. The
existing `TMDB_KEY` or `TMDB_API_KEY` supplies movie identity. No BookMyShow login,
private API or account cookies are used.

Source failures back off until the next shared 12-hour boundary and retain a previous
verified observation for at most two days, labelled Last checked. Empty or blocked
lookups render no BMS card. Discovery stops if no usable catalogue is available;
partial coverage is reported explicitly by the scheduled job. No source count is shown as zero when
unavailable. Released films stop showing counts even if their cache is fresh.
Movie metadata and FILMEE's own interest mutation and ticket run independently.

Public pages can change, omit films or reject server requests. Catalogue pages
always use fresh rendered HTML through Firecrawl's basic extraction route:
a direct HTTP 200 can contain only an initial grid or an empty SSR shell. Movie
detail reads also select the free basic extraction route up front. Explicit
`BMS_SOURCE_PROVIDER=direct` keeps direct-only diagnostics; denied direct reads
do not automatically select another route.
Requests use `maxAge: 0` and `proxy: basic`, and accept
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
verified release within six months. Discovery queries and returned metadata both
enforce the seven requested original languages. Other or missing language codes
are excluded. Displayed language labels also use that seven-language list.
An India theatrical-date discovery record is not required, since these are often
missing; the film's BMS date must still match a primary or India date in TMDB details.
TLS verification is enabled explicitly on the extraction request.

The provider currently supports initial requests without an API key. FILMEE deliberately omits account keys from these requests; no
`FIRECRAWL_API_KEY` or source-authorization environment flag is required by the
restored free method. Anonymous quotas and availability remain external dependencies. Failed extraction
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

Discovery version 7 persists each regional catalogue separately. The authenticated
daily job warms those sources serially before scanning movie metadata, so each
rendered request fits its own serverless time limit. A failed source can retry in
the authenticated job; public reads retain daily backoff. Successful current-day
sources remain cached. Persistent reads observe saved background updates across
server instances. Old clipped aggregate catalogues cannot become successful
rendered discovery after migration. The job records source URLs, listing counts
and controlled failures, and flags fetch/cache failures rather than claiming complete
coverage. Date/credit disagreements are counted separately as withheld data;
those counts are never rendered. Chandigarh discovery covers Punjabi listings. Cached movie failures can recover during the authenticated refresh.

Checks:

```sh
npx vitest run --config vitest.bookmyshow.config.ts
npm test -- tests/bookmyshow-interests.test.tsx tests/movie-interest-button.test.tsx tests/movie-details-release-actions.test.tsx
npm run typecheck
npm run build:verify
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npx playwright test tests/e2e/bookmyshow-interests.spec.ts tests/e2e/movie-interest-ticket.spec.ts --project=mobile-chromium --project=desktop-chromium --output=/tmp/bms-ui-qa
```

The scheduled endpoint uses a short-lived GitHub Actions OIDC identity scoped to
this repository, exact workflow, audience and main/preview refs. No new secret is
required. Main and the two explicitly allowed BookMyShow preview refs can run
the refresh after a matching deployment succeeds. Unrelated branches and
workflows remain unauthorized.
An optional manual workflow input probes ordinary logged-out browser access on a
GitHub runner using its existing TLS trust. It is a diagnostic of the direct route
and does not run as a prerequisite for the working extracted-source refresh. It uses no account cookies, stealth settings,
challenge solving or certificate changes. This probe must not be reported as
working scraping unless public pages and verified counts actually load.

Live verification on 12 October 2026: fresh basic extraction returned source HTTP
200 for BMS detail and upcoming catalogue pages. The complete service verified
Jailer 2 at `223K+` for the Tamil/Telugu event and `146K+` for its separate Hindi
event against live TMDB metadata. Rendered catalogue discovery also verified
Dune: Part Three at `50.1K+` for its English/Hindi event. These are source observations,
not production constants. Direct requests can return Cloudflare blocks or
incomplete catalogue HTML; fresh rendered extraction supplies the usable source.

Visible pages revalidate at the 7am boundary, periodically read the saved result
while a background job finishes, and remove counts at India midnight on release
day. Navigation and document-visibility recovery keep the existing cancellation
behavior. Final deployed API and scheduled-job readbacks are recorded in PR #77.

14 October 2026 scheduled-run failure: the job requested the old apex domain
`https://filmeeweb.com`, which returned HTTP 308 with `Redirecting...` to the
canonical `https://www.filmeeweb.com`. Curl's `--fail` accepts redirects, so the
inventory JSON parser exited with code 5 before any regional source or movie
refresh. This failure concerns BMS interest observations; it does not run or
invalidate the independent box-office importer or Filmee interest saves.

The workflow now calls the canonical production host and runs
`scripts/refresh-bookmyshow.sh`. Authenticated requests require HTTP 200 with a
JSON object and never follow redirects carrying the refresh identity. Redirects,
authorization failures and malformed responses have explicit diagnostics.
Network errors, HTTP 429 and HTTP 5xx get one automatic retry, with a new
short-lived identity. Exhausted failures still fail the job and notify the owner;
alerts have not been disabled. The same daily source verification, six-month
window and bounded stale observations continue to apply. The optional
`browser-access` diagnostic is normally skipped and is not a refresh failure.


The same scheduled workflow publishes the BMS tracker after the movie refresh.
It also refreshes verified tracker events directly through the existing detail
extractor, including TBA events whose movie identity and credits can be verified.
Successful movie observations append timestamped fixed-EST daily history in
`bookmyshow_daily_snapshots`; no old reference-table date is fabricated into a
precise observation time. Tracker totals reuse these movie cache records.
