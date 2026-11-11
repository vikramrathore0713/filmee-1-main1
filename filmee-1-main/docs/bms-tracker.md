# Filmee public BMS Interest Tracker

The public `/bms-tracker` route reads cached figures through the existing
`GET /api/bookmyshow-interests?tracker=1`. Guests can sort, search, export/share
images and open existing movie details. Visits never trigger tracker scraping.
The home entry is immediately left of Trophy; only the landing flame animates.
The native header includes iOS/PWA safe-area spacing above back/title/search.

## Current counts and movie pool

Films Discourse is a reference for its hyped upcoming movie pool and reported
gains. Its numeric totals are **not** used in production cards or share images.
Current totals come exclusively from Filmee's existing verified BookMyShow
movie-cache readings, the same records served on movie details. If a newer
movie reading exists after publication, the cached public read reconciles it.
A rounded label such as 163K+ supplies its published 163,000 floor; Filmee does
not invent the exact hidden count. Event counts are never summed across cities.

Filmee's stored movie identity, release dates and posters remain authoritative.
The verified event registry contains identities/observed official URLs, never
hardcoded numbers, gains or release dates. The window defaults to 120 days,
configurable with `BMS_TRACKER_WINDOW_DAYS` (1–365). Released/distant dated films
are excluded; verified upcoming TBA films remain eligible. Maximum five per
ranking, with metric descending, total descending and release date ascending.

If the reference website fails or is stale, its previous verified pool remains
usable. Its clock cannot expire otherwise fresh BMS totals. Unverified BMS
counts are withheld; an older reference total is never used as a fallback.

## Own historical tracking

Precise Filmee BMS history did not exist before this change. The older tracker
imported calendar-date history from Films Discourse; those records remain intact
but are not used as timestamped Filmee observations.

Every successful movie reading and tracker publication appends a verified
observation to `bookmyshow_daily_snapshots/<movie>_<event>_<EST-date>_EST`.
The period uses fixed UTC-5 (Etc/GMT+5), with 10 AM / 10 PM scheduled readings.
Firestore transactions preserve all observations and deduplicate repeated
movie/event/count/observation-time records. True zero changes remain zero.

As requested, displayed Today / 7-day gains come from Films Discourse's reported
gains, verified against its real dated historical counts. They are independent
of Filmee's newer BMS totals and are never recalculated by mixing those clocks.
Missing/inconsistent reference history remains —; recent verified reference
gains can survive a temporary source outage for up to two days. The imported
reference history remains in its original Asia/Kolkata daily documents.

The October 19 ingestion refactor accidentally substituted Filmee's incomplete
timed history for these display gains. The restoration keeps each reference
period only when its reported delta reconciles with the same event's dated
reference counts. Reference age is checked separately on every public read,
including warm-cache and failure fallbacks; BMS checks cannot extend it. Older
reference revisions cannot overwrite newer verified gains. A reference failure
makes an explicit refresh partial while independently verified BMS totals remain
available. Preview refreshes return their validated results without persisting
movie counts, histories or tracker figures to the production database.

Filmee continues recording its own timed BMS history for future use. Its daily
and weekly calculations compare actual observations around 24 hours / seven
days earlier, with a three-hour tolerance for scheduler/provider delays. These
are not substituted into the current reference-based gain rankings. Precise
24-hour/seven-day own-history coverage still needs to accumulate.

## Shared refresh and reliability

`bookmyshow-refresh.yml` schedules **10 AM and 10 PM fixed EST (UTC-5)** year-round,
cron `0 3,15 * * *`. Its priority tracker job refreshes the small verified event
pool before broad movie discovery can consume the extraction provider's quota.
The broad scan republishes from those same records afterwards.
Current-period successful movie readings are reused, not scraped twice.
Lightweight recovery checks at minutes 17 and 47 inspect saved public timestamps;
they do not scrape when eligible movie readings and publication are current for
the 03:00/15:00 UTC period. They retry incomplete/missed periods independently
of the broad scan. GitHub schedules remain best effort, not exact-time guarantees.
The standalone tracker workflow remains for manual recovery/preview validation;
it has no competing scheduled job. Its explicit `force_refresh` dispatch input
can recheck verified BMS events within the current period; default runs still reuse
current counts. This option requires the existing private OIDC producer identity.

Public reconciliation updates `sourceUpdatedAt` from actual movie observations,
never replaces a newer published observation with an older cache record, and
recomputes per-period failure status after recovery. Cards show their actual
count-check times; the footer labels the latest count check, rather than the
aggregate publication time. All tracker timestamps use fixed EST, UTC-5 year-round.

On October 15 the 03:00 UTC run began at 07:49 UTC. Its broad scan hit extractor
HTTP 429s and left two eligible tracker events stale. The 15:00 UTC scheduled
run had not started by 17:10 UTC. Ramayana's shared movie cache held a 169K+
reading at 15:43 UTC, while a direct verified BMS page read at 17:12 UTC showed
172K+. Reconciliation had updated the card but retained the older 08:05 UTC
publication clock, explaining the misleading footer. The twice-daily cadence
can still differ from BMS between cutoffs; no counts are fabricated to match a
screenshot and no visitor-specific tracker scrape is introduced.

Each event refresh is a bounded private invocation of the existing extractor,
TMDB identity/credits checks and persistent movie cache. Only server-verified
TBA events can accept a missing Filmee date or an explicit BMS subtitle; the
base title, director and cast must still match. A published BMS date must be a
future release. Filmee's release metadata remains TBA when its own date is
unknown rather than inventing or copying a release date. There is no new extraction provider or paid API.

GitHub OIDC authorization requires the exact repository, workflow, branch and
short-lived audience. The combined main workflow can request the tracker
publication audience; public clients cannot call producers or write history.
Temporary failures retry automatically, preserve recent verified readings and
remain observable rather than disabling failure alerts. Counts expire after
two days. Public prepared/cache reads have a 2.5s deadline and 60s server/CDN
caching; the browser retains bounded figures and retries automatically.

## Public manual refresh

The small refresh icon at the tracker header's top right is available to guests
and members. An explicit POST to the existing
`/api/bookmyshow-interests?tracker=1&refresh=1` forces current BMS readings for
the server-verified tracker pool, then republishes the Films Discourse pool and
verified reported gains. Opening the tracker or reading refresh status never
starts scraping. Client-supplied movies, URLs or figures cannot choose what the
public producer writes. The existing private producer still requires GitHub OIDC.

A Firestore transaction gives one public job a 90-second lease and a shared
two-minute cooldown from its start. Concurrent visitors join the same job;
subsequent requests load its saved figures. Two bounded workers reuse the
existing extractor, movie identity verification, persistent cache and history.
Network requests share a 42-second budget within the existing 60-second function.
Interrupted jobs expire; failure permits retry after 30 seconds. No new paid
provider, scraping dependency or scheduled job is introduced.

Saved cards remain readable while the refresh runs. Partial source failures are
reported rather than shown as complete success; previous verified counts and
bounded reference gains remain intact. A source-clock failure is never replaced
with invented gains. Normal 10 AM / 10 PM fixed-EST schedules remain unchanged.

The completed shared job returns fresh tracker figures directly, bypassing the
normal public-response cache. In the refreshing browser, movie-detail memory
cache and URL version are invalidated together, including across local-storage
tabs. An older in-flight request cannot repopulate that cache after invalidation.
An older automatic tracker response also cannot replace a newer manual result.
Tracker and movie details continue using the same backend BMS records.

## Sharing

See `bms-tracker-sharing.md` for the reused review-sharing utilities, current
ranking export, 1080px image, tap-time IST timestamp and platform limitations.

## November 11 gain refresh correction

Explicit refresh starts the FilmsDiscourse leaderboard and dated history reads
concurrently with the independent BMS collector. The reference capture finishes
before slower BMS reads can consume the shared request budget, and publication
uses that verified capture without another scrape. The existing lease, cooldown,
source clock checks and history verification still apply. Preview checks remain
isolated from production figures.

Public responses expose the reference update time separately from count checks.
The browser merges counts by their observation time and reference gains by their
own update time: a later BMS total cannot block a corrected reference gain, and a
late response cannot restore older gains. The UI says “since previous day” and
shows “Gains updated” separately. The captured Nov 11 King report validates
120,000 reference interest, +2,000 daily and +16,000 over seven days; these are
regression fixtures, not a production-data fallback.
