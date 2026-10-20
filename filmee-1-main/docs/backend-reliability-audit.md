# Collection reliability audit — 19 October 2026

Historical release audit. For the current schedules and CI policy, see
[20 October Actions optimization audit](actions-optimization-audit.md).

Preview branch: `preview/backend-reliability`, based on main
`4132291354139c6dc335bcfe94d9c4aff5f97088`. PR #130 and its merged interest/navigation
preview were reviewed before this work. The user authorized publication to main
after final checks; production deployment and readback results are recorded in
PR #137.

## Evidence and exact failure causes

| Incident | Actual execution evidence | Cause |
| --- | --- | --- |
| BMS tracker fails in seconds | [39329855124](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39329855124), job 118325003318: `movie:1003596`, `extractor_http_429`; tracker publication then succeeds with eight films | The movie's source observation fails, while saved aggregate publication succeeds. The shell deliberately exits 1 for the delayed film. This is an upstream extractor rate limit, not the ten-minute Actions limit. |
| Earlier BMS tracker failure | [39294526267](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39294526267), job 118203477301: `source_release_mismatch` for the same movie | BMS and TMDB release identity do not pass the exact date check. No evidence in the log establishes which upstream date is correct. Keep the count quarantined; do not relax identity validation or invent a release date. New classified state makes this distinct from network failure. |
| Long BMS refresh fails | [39318003034](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39318003034), job 118284633381, 20:16–20:29 UTC | Catalogue scanning and numerous verified movie refreshes succeed. The **final duplicate tracker publication** fails on `extractor_http_429`. The broad catalogue is incorrectly coupled to another collector's failure. The repeated regional/movie reads explain runtime; it is not evidence of an Actions timeout. |
| Browser access skipped | Same BMS workflow | Its `if` requires an old preview branch AND an explicit `probe_browser=true` input. A main scheduled run cannot satisfy it. This is intentional conditional exclusion, not a browser crash. The diagnostic is now available via explicit manual dispatch on main too. |
| Box-office import, six minutes, multiple annotations | [39334684066](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39334684066), job 118341075505 | Successful listing/tracker imports are mixed with Street Fighter report/day parser failures, missing Jailer tables, and an overseas parser failure. Separate freshness verification fails for Hindi/Telugu/English. Four repetitions of hardcoded complete-report checks add duplicate errors; one read temporarily falls back to a checked-in snapshot, then returns Firestore on subsequent reads. That fallback does **not** prove missing Firebase credentials. |
| Overseas saved figures / delayed warning | Same import; [read-only source capture](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39338982616) | Boxoffy changed US coverage from three map dates plus extra dates to five map dates, with `US_EXTRA={tickets:0,usd:0,byDate:{}}`. The parser required at least one extra date, so valid new data was rejected. Last-good preservation correctly retained old figures, but the parser and coupled scheduler prevented recovery. |
| Apparently successful later box-office run | [39338701066](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39338701066) | This was the separate Ramayana INR timer; catalogue/overseas freshness checks were skipped. Its green result does not establish recovery of the failed catalogue or overseas pipelines. |

The current public Sacnilk capture also proves a scope change: Street Fighter's
overall URL serves **Street Fighter (Tamil)**, while its Fourth/Fifth/Sixth Day
articles serve **Street Fighter**, all-language tables. Treating those as one
report can contaminate language totals or cause identity rejections. The new
contract emits `source_language_scope_mismatch` and preserves the last verified
overall report. Independently verified day reports remain separate observations.
Jailer's old 2025 URLs redirect to 2026 URLs; its current overall article genuinely
contains only a date table. Missing state/city/format tables cannot be fabricated.

No inspected log shows an expired OIDC token, Firebase permission denial, OOM,
dependency installation failure, or workflow timeout as the primary cause of
these incidents. Extraction HTTP 429 alone does not prove whether the provider
quota, anonymous access, or its underlying source caused the limit. Resolve that
with the provider's authorized account diagnostics.

## Changes

* `server/collection/runtime.js`: durable per-adapter job lease, bounded backoff,
  last attempt/success/source clocks, processed count, duration/retry count,
  stable incident fingerprint, last-good snapshot, transactional publication,
  and rejection of expired workers/older source revisions.
* `server/collection/provider.js`: provider-wide persisted circuit for HTTP
  401/403/429 across movies, requests and cold starts; Retry-After is retained.
  Denials never trigger a different access route. A short process cache bounds
  health-document reads; in-flight requests can finish after another worker is
  denied, but subsequent work observes the shared backoff.
* `server/bookmyshow/{cache-store,pipeline,provider}.js`, `service.js`: stage
  verified observations; publish counts, timed history, and job success
  atomically. Duplicate observations are idempotent. Decreases and large
  increases are quarantined for review, not silently smoothed or accepted.
* `server/bookmyshow/tracker.js`: daily/weekly deltas now compare the same BMS
  event and timed count basis as the displayed total. The third-party tracker
  is discovery only. Missing comparable BMS history is unknown, never a copied
  third-party delta or a fabricated zero. Existing ranking controls are retained.
* BMS extraction is an explicitly selected, credentialed, authorized adapter.
  No automatic proxy/provider fallback follows a direct access denial. Missing
  access configuration is a configuration failure, not an apparently successful
  empty refresh. Browser diagnostics remain ordinary logged-out access.
* `server/box-office/{boxoffy,overseas-pipeline}.js`: accept and reconcile zero
  extra US dates; store overseas observations independently from India imports.
  `catalog-store.js` overlays the verified independent snapshot on existing
  routes. No scheduled India import waits for or fails because of Boxoffy.
* `store.js`, `advance-report.js`, `utils/overseasAdvance.js`: additional movie-ID,
  unit/currency/date/integer-count, capacity and source-scope checks. Existing
  identity, source-origin, sum, AST safety and currency reconciliation checks
  remain enforced. Overseas values remain **estimated ticket value**, never
  confirmed revenue. Unavailable seats and paid tickets remain distinguished.
* Manual refresh forces source work where eligible, bypasses the report memory
  cache, reports partial/failure outcomes, coalesces requests, respects provider
  backoff and retains actual observation timestamps. Frontend clients check HTTP
  failures and preserve longer Retry-After intervals. Existing layout/styles and
  navigation are retained; only status/methodology wording changes.
* Preview source jobs use isolated `collection_pipeline/preview-...` snapshots.
  Public preview refresh stages financial writes in an in-memory read-through
  store. Preview jobs cannot import into production financial documents.
* `.github/workflows`: BMS discovery and tracker are independent jobs; remove
  duplicate tracker republishing; introduce independent overseas scheduling.
  `scripts/collection-workflow.mjs` writes classified JSON artifacts and job
  summaries, and maintains one unresolved GitHub issue per pipeline. An unchanged
  incident generates no repeated issue/comment. Scheduled source degradation
  exits operationally cleanly **with a degraded report/open issue**, not a claim
  of fresh data. Manual/preview runs retain strict failure exits. Monitoring API
  failures and process crashes remain visible failures. Redundant hardcoded-film
  check loops are removed; freshness and parity checks remain after healthy imports.

## Operating contract

No HTML adapter can guarantee collection through arbitrary schema changes or an
access block. The guarantee here is **fail closed without corrupting published
figures**, independent recovery and explicit freshness. Adapter replacement must
provide verified identity/release, scope/period, units/currency, source attribution,
source observation time (or explicit unknown), and reconciliation evidence.
Unknown observations must stay null. Website responses are never executed.

An unchanged but successfully rechecked source is a valid check. Its source clock
does not advance. Source age and last successful fetch are different measurements.
Collection listings that publish no observation timestamp retain an unknown source
clock; a FILMEE fetch time must not be called the source's update time.

Private job health: authenticated `POST /api/box-office?health=1` and
`POST /api/bookmyshow-refresh?tracker=1&health=1`, using the existing exact
repository/workflow OIDC audience. Public endpoints continue to expose prepared
data only. Firestore Admin writes require no public-rule expansion.

## Required setup and legitimate source access

Existing deployment requirements remain `FIREBASE_SERVICE_ACCOUNT_JSON` for FILMEE's
project and server-side `TMDB_API_KEY` (or `TMDB_KEY`). The GitHub workflow's
short-lived OIDC identity replaces permanent import credentials. No new secret is
needed for the overseas scheduler. GitHub Actions needs `issues:write` for deduplicated
incident issues, alongside the existing `id-token:write`/read permissions.

For authorized BMS extraction, explicitly select `BMS_SOURCE_PROVIDER=firecrawl`
(or `firecrawl-catalogue` for authorized rendered catalogues and direct movie
pages), configure a valid server-only `FIRECRAWL_API_KEY`, and set
`BMS_SOURCE_AUTHORIZED=true` **only after the operator has established permission
for the intended use**. A paid extraction account is not itself BMS permission.
Direct access denials are not routed around. If BMS cannot authorize the use,
request an official/partner feed or approved data-sharing arrangement; stop
scraping rather than adding CAPTCHA workarounds. No such arrangement is verified
by this audit.

Sacnilk and Boxoffy have accessible public reports, but no stable licensed API or
automated reuse permission has been demonstrated here. Ask each publisher for a
versioned feed/data license. Boxoffy's country counts contain estimates, blocked
seats, partial coverage, assumed prices and some missing market scan times.
Those limitations are retained; do not present them as audited paid revenue or
invent market timestamps/FX conversions. A provider's upstream seat-map methodology
cannot be independently certified from its aggregate public report.

## Cadence and smallest practical scheduler choice

| Pipeline | Recommended cadence | Notes |
| --- | --- | --- |
| BMS tracked events | Twice daily at the existing fixed EST boundaries; half-hour recovery checks respect durable source backoff | Faster checks require a provider-approved quota/feed; do not hammer 403/429. |
| Broad BMS discovery | Twice daily initially; daily is sufficient if quota/cost constrained | Independent of tracked event publication. |
| India/worldwide collections | Hourly during active releases; archive detail rotation can be daily | Preserve per-language leases and bounded source pacing. |
| Overseas presales | Hourly check while presales are active | Provider publishes several times daily; a recheck cannot manufacture a newer scan. |
| Dedicated Ramayana INR | Existing three-hour cadence | Kept independent and date-gated. |

Retain GitHub Actions for now: it is already configured, supports OIDC and
artifacts, and the actual failures are data contracts/access, not proof that a
new service is necessary. Timers are best effort and can start late; this cannot
meet a strict real-time delivery SLA. If minute-level scheduling becomes a real
requirement, the smallest migration is Cloud Scheduler invoking one existing
Firestore-backed worker per provider, on Cloud Run/Functions with service-account
OIDC and the same adapters/leases. A queue is only needed when work exceeds one
bounded invocation; it should not be added just to retry denied sources.

No new paid service is provisioned. Added storage is bounded health/snapshot data
and small Firestore writes; existing Firestore and Vercel quotas still apply.
Hourly overseas jobs add roughly 720 short executions/month. Runtime costs depend
on the repository's included Actions minutes; do not promise $0 over quota.
Authorized extraction/licensing pricing needs the provider's actual plan.
An optional three-job Cloud Scheduler migration is commonly within its small
free allowance, then roughly US$0.10/job/month; Cloud Run/Functions execution,
networking, Firestore and licensing are additional and region/plan dependent.
No migration or billing-plan change is included in this preview.

## Verification ledger

The initial read-only capture at 23:02 UTC retrieved current Boxoffy JSON/HTML and
Sacnilk articles. Before repair, the Boxoffy parser rejected the empty extra-date
map. After repair, the same capture validates and reconciles every published
market and worldwide total. Its US source scan is **2026-10-19 21:21:42.978 UTC**.
The production API at capture time still showed a failed overseas refresh with
last-good source scan **15:38:57.981 UTC**, checked **20:45:51.649 UTC**.
The BMS aggregate was stale; movie `1003596` retained an observation from
**2026-10-18 17:33:32.134 UTC**, while other movies were newer. These are observed
timestamps, not proof that every country or source value is currently fresh.

Final preview deployment, live database round-trip results, test counts and
remaining failures are recorded in the PR and final handoff. Unit/fixture/browser
checks are distinct from live source authorization and production deployment.
Production schedules change only when this preview is merged. The overseas job
also runs on the merge push, after the matching deployment is ready, and verifies
the actual production database publication through the public read API.

### Preview verification progress

The first independent deployed overseas run
[39340609821](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39340609821)
completed a real source fetch and isolated Firestore publication at
**2026-10-19 23:18:12.720 UTC**, processing seven market/aggregate records. Its
source scan remained **21:21:42.978 UTC**; it did not relabel the check time as
new source data. A second run correctly returned `cooldown`, `attempted:false`,
without duplicating work. The public API round-trip is checked on subsequent
successful source runs, with timestamps and storage recorded in their logs.

Local verification: 382 box-office tests; 126 collection/source/history/incident
tests; 69 frontend/cache tests; TypeScript and production/PWA budgets passed.
The first CI box-office execution exposed an obsolete test assumption that all
six language requests must proceed after the same provider returns 403. The
updated test checks a partial result, one failed-language request and no more
than six requests, allowing the new circuit to stop later denied-provider work.
Financial correctness assertions are retained. Final CI and browser results are
linked in PR #137.

The isolated Firestore **public API round-trip passed** in
[39340959084](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39340959084):
`verified:true`, `storage:firestore`, source scan **21:21:42.978 UTC**, checked
**23:21:34.575 UTC**, read back at **23:21:36 UTC**. This verifies an actual
preview database write and frontend endpoint retrieval, not just a fixture.
Production publication follows the user's authorization after final checks; its
results are recorded separately in PR #137 so this preview verification is not
misrepresented as a production write.

All 74 targeted desktop/mobile Chromium cases passed across the initial run and
focused reruns. Two outdated setup assumptions were corrected: selecting Advance
for a presale-only film, and explicitly selecting Hindi when entering from the
all-language Advance catalogue. Two mobile route timeouts passed unchanged on
focused rerun; the initial failures remain recorded. No navigation implementation
was changed. Additional API regressions verify that a preview identity cannot
publish overseas data into production, even when it calls the production host,
and that `mode=validate` stays isolated.

BMS rounded labels such as `206K+` are retained in cards and shared images.
Changes derived from rounded published counts carry `≈`; they are not exact
person-level deltas. The raw source label is validated against the sorting value,
and unknown history stays unknown. No source figure is hardcoded in the
application; captured figures exist only in regression fixtures.
