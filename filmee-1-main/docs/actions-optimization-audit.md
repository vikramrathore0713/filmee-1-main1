# FILMEE Actions and collection audit — 20 October 2026

Base main: `04c37bbe4b4bd8481f4c08da3e165d3348baac7a`. The merged
`preview/backend-reliability` and the open preview branches were reviewed first.
This work uses `preview/actions-data-optimization`; it does not discard another
unmerged preview. Publication is through `vikramrathore0713` only. Final commit,
deployment, CI results and any later production execution are recorded in the PR.

## Complete workflow and trigger inventory

| Workflow | Previous automated triggers | Updated triggers and coverage |
| --- | --- | --- |
| `bookmyshow-refresh.yml` | 03:00/15:00 UTC; recovery at :17/:47 every hour; selected pushes | Only 04:30/16:30 UTC and manual dispatch. Independent tracked-event publication and six-month catalogue discovery; all 14 city/catalogue sources retained. Optional logged-out browser diagnostic remains manual. |
| `box-office-refresh.yml` | Hourly :17; separate Ramayana INR every three hours at :30; selected pushes | Only 04:30/16:30 UTC and manual dispatch. All six languages and all three stable advance partitions remain. An `always()` step checks Ramayana INR after the catalogue lease is released, even if a language is partial. |
| `overseas-refresh.yml` | Hourly :43 and selected pushes | Only 04:30/16:30 UTC and manual dispatch. Existing worldwide, US/Canada, UK, Australia and other published market/date observations retained; public database readback remains after a successful publication. |
| `bms-tracker-refresh.yml` | Manual and old preview pushes | Manual recovery only. Shares the BMS workflow concurrency group; backend leases prevent duplicate source observations. |
| `collection-audit.yml` | Manual and every old reliability-preview push; duplicate backend/type/build jobs | Manual read-only source capture only; production dependencies cached. Backend/type/build verification remains in the main CI workflow. |
| `filmee-predict-checks.yml` | Full three-project browser matrix on every app PR; manual | Essential quality/server/unit/rules/build checks on PRs; affected browser specs for UI changes, including iPhone WebKit. Main runs the full existing regression selection on desktop Chromium and mobile WebKit. Full manual dispatch runs all frontend units and all browser specs across three projects. |

These are all six repository workflows. Every scheduled GitHub data workflow has
exactly `30 4 * * *` and `30 16 * * *`: 10:00/22:00 Asia/Kolkata, without DST.
No production data workflow has a push or pull-request trigger. Timers are target
times; GitHub can start them late. No deployment or security workflow was disabled.

An additional existing Firebase function, `refreshTmdbMetadata`, was found outside
Actions. It refreshes expiring TMDB metadata, not financial figures. Its **code**
now uses `30 4,16 * * *` UTC instead of Monday 03:00 UTC. This change is not a
Firebase deployment. The existing deployed function/timer must be inspected and,
if already provisioned, updated by its operator. No new Cloud Scheduler/Functions
resource, billing plan or paid service was provisioned. Manual snapshot/migration
scripts have no recurring workflow; no Vercel cron is defined.

## Root causes and repairs

* [CI #76](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39342372724):
  quality, desktop Chromium and mobile Chromium passed. The single WebKit failure
  was `prediction-share.spec.ts`, first PNG-export test: Share image could not be
  found within eight seconds. The downloaded trace shows the Suspense message
  “Opening prediction share…” and an unfinished first request for
  `/components/predict/PredictionShareSheet.tsx`, not an incorrect PNG. Vite now
  warms that module; the fixture awaits module readiness before exercising the
  unchanged click/export assertions. There is no automatic test retry. The final
  `verify` failure was the correct propagation of that browser failure.
* CI installed three browser projects and deleted large unused preinstalled
  toolchains on every runner. Unconditional cleanup is replaced with the
  measured/conditional reservation described below. Ordinary runs retain two
  different browser engines; mobile Chromium remains in full manual coverage.
  Draft PRs run essential quality checks; expensive browser verification starts
  on ready-for-review and subsequent relevant UI updates. Browser binaries and
  npm downloads are cached. Frontend unit files run once in
  one Vitest invocation; duplicate `predict-draft` execution and duplicate audit
  quality jobs are removed. Obsolete same-PR/branch CI runs are cancelled safely;
  production imports are never cancelled mid-write.
* [Catalogue #109](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39355779552)
  took 5.20 runner minutes: Hindi, Tamil, Telugu, Kannada and English were partial;
  Malayalam was complete. `language_not_available` was a verified exclusion
  warning, not the primary failure. Source loss of sections and Street Fighter's
  inconsistent scopes caused the failures. The scheduled wrapper converted a
  classified partial exit into a green execution. It now retains the failure exit
  for scheduled runs too; details-only degradation also fails the aggregate check.
  One deduplicated incident per pipeline still records the actionable problem.
* Current live Sacnilk responses were captured before changing parsers. The
  Street Fighter tracker is all-language **Street Fighter**; its overall article
  is **Street Fighter (Tamil)** and contains only a date table. An old scoped
  title in saved metadata rejected the valid canonical tracker and its valid
  all-language day articles. The repair accepts only the exact base title plus
  an explicit matching language and unchanged release date. Each report still
  verifies its own title, release, period and scope. A rejected overall article
  cannot interrupt independent day collection. Incompatible articles and missing
  Jailer sections remain partial; verified historical tables are preserved.
* Embedded tracker JSON previously depended on newline-separated declarations.
  A bounded balanced JSON reader now accepts formatted or minified declarations
  and rejects incomplete/non-JSON data without executing source code.
* Scheduled transport wrappers disabled the existing validated-report cache by
  changing fetch-function identity. Scheduled imports now explicitly opt in.
  The bounded five-minute cache retains original observation/import timestamps,
  reuses validated reports and retains permanent-validation failures and their
  linked-report coverage. A cached rejection remains a rejection. Manual force
  refreshes bypass this cache. Unauthorized/blocked responses are not routed
  through alternative providers. Transient network retries remain bounded.
* EST BMS boundaries and one-/three-hour freshness thresholds disagreed with the
  requested IST schedule. Hour-indexed discovery/day rotations could repeatedly
  select the same half of a pool at twelve-hour intervals; they now advance by
  refresh slot, with regression coverage for both halves. A shared twelve-hour
  IST clock now drives BMS,
  Ramayana and ordinary/overseas advance freshness. Existing `_EST` history IDs
  and their timezone remain unchanged for backward compatibility; gains compare
  actual timed observations, not the filename's calendar day.
* Ordinary box-office GETs previously triggered source recovery, and per-movie
  BMS GETs could collect on a cache miss. Prepared reads now perform no source
  work. Scheduled producers and explicit manual refresh retain their existing
  leases, deduplication, force semantics, real status and preserved timestamps.
  The legacy API `refreshStatus: hourly` capability flag is retained for contract
  compatibility; the actual cadence is the documented two IST slots.

## Accuracy, BMS history and monitoring

Production BMS logs in run 39349054184 report **6 eligible**, **7 films with daily
history**, **0 with weekly history**, and real check timestamps. The null output
was permitted by incomplete shell test publications; the script now rejects a
missing/null eligible count, history counters or publication/source timestamp.
Zero films with seven-day baselines is valid; a movie's unavailable baseline is
still null, never zero or an unrelated provider's gain. Direct observations only
started recently; this audit cannot create seven days of verified history.
Snapshots remain idempotent and count decreases/spikes remain quarantined.

An ordinary public BMS detail request returned HTTP 200 on 20 October and rendered
`Avengers: Doomsday`, **397K+**, **18 Dec 2026**, and the expected named credits.
This verifies what the source page displayed, not a completed independent
TMDB/date comparison or a database publication. Production's saved extractor-429
incident remains unresolved. No permission or provider settings were silently
changed. Dynamic BMS catalogue coverage still needs an authorized supported feed
or the existing explicitly approved adapter. This change introduces no paid API.

Health adds source name, outcome, retrieved/updated/rejected counts, HTTP status
where observed, attempt/success/source clocks and duration. Value-change counters
exclude timestamp-only updates. Where a parser fails before records can be
enumerated, `recordsRejected` is **null**, not an invented count. Source HTTP 200
does not imply successful validation. Atomic writes and last-good retention are
unchanged. GitHub issue updates are deduplicated; truthful failed workflow exits
can still generate GitHub Actions emails according to the account's notification
settings. This code cannot change the user's notification preferences.

## Measured runtime and monthly budget

All jobs use standard Ubuntu runners (Linux multiplier 1). The estimates below
round **each job** up to a whole minute, then sum; parallelism is not a discount.
They exclude queue delay and include setup. The catalogue retains a 40-minute
ceiling for 18 serial partition calls, bounded retries, deployment readiness and
Ramayana; that ceiling is not reserved/billed time and does not change the
measured normal-run estimates. Actual billing remains GitHub's
authoritative account metric; 1,805 minutes was supplied by the user, not verified
through an account-billing API.

| Measured baseline | Runner runtime | Rounded minutes |
| --- | ---: | ---: |
| Catalogue #109 | 5.20 min | 6 |
| BMS #53 broad / tracker (includes deployment wait) | 2.85 / 1.20 min | 3 / 2 |
| Broad BMS 39318003034 before duplicate-tracker failure | 11.95 min | 12 |
| Overseas #7 | 0.22 min | 1 |
| CI #76: quality / WebKit / mobile Chromium / desktop Chromium / gate | 3.50 / 16.72 / 10.02 / 11.92 / 0.07 min | **45 total** |

A focused live Street Fighter check verified tracker and three day observations
in **6.55 seconds / 9 requests**; the next language reused verified work in
**0.70 seconds / 2 requests**. This is a focused warm-process adapter measurement,
not a claimed full production-catalogue runtime or guaranteed serverless reuse.
The source scan remained **01:30 UTC**, separate from the **02:26–02:27 UTC**
checks. Invalid scoped articles stayed rejected. The final regression also checks
that rejection and linked-report coverage survive cache reuse.

At 60 refresh slots per 30-day month, budget about **720 minutes** using recent
execution times (7 catalogue+Ramayana, 3 broad BMS, 1 tracker, 1 overseas per slot).
Use **1,260 minutes** conservatively if every broad BMS scan returns to its
12-minute healthy runtime. For 31 days these are **744 / 1,302**. This replaces
720 hourly catalogue jobs, 240 separate Ramayana jobs, 720 overseas jobs and
1,500 broad/recovery BMS workflow starts per 30 days.

Reserve roughly 400 minutes for development, full main verification and manual
runs: projected **1,120–1,660 minutes/month** (1,144–1,702 for 31 days). This is a
planning envelope, not a hard spending cap; commit volume, cold caches and source
latency affect it. Remaining current-month free capacity is not reset by this
change. Do not enable paid overages. New CI durations and test results are linked
in the PR after execution; no unrun workflow is described as passed.

The full manual browser selection lists **2,082 cases across 90 files** (three
projects). It has a finite 120-minute job limit, versus 25 for automatic
regressions, so the full selection is not automatically cut off by the smaller
regression limit. It is manual only, has no automatic retries, and is not included
as a routine monthly run in the budget. Its actual runtime has not been measured;
reserve capacity before requesting repeated full runs.

## Verification and remaining operator actions

All six workflow YAML files pass unique-key parsing and actionlint 1.7.12,
including expression checks. Regression tests assert the exact two cron targets,
absence of production push triggers, Ramayana inclusion, browser scoping,
source-scope validation, preserved failure state, idempotence and prepared reads.
Local/CI test totals and deployment evidence are recorded in the PR to distinguish
fixture tests, live read-only source validation and actual database writes.

Remaining limits: publisher-omitted tables/scoped reports cannot be fabricated;
BMS extractor quota/access and release identity still require operator/provider
resolution; some markets do not publish independent scan timestamps or confirmed
paid revenue. Existing estimates retain their labels and currencies. No new FX
assumptions or financial figures are introduced.

After merge, manually dispatch the production import/overseas/BMS workflows when
an immediate live run is needed; ordinary merge pushes intentionally do not run
them. Otherwise the next target is 04:30 or 16:30 UTC. This session has no Firebase
Admin deployment credentials and no callable Actions dispatch tool; any unrun
production workflow and the existing Firebase timer deployment must be reported
as pending operator verification. The previous audit's live overseas Firestore
round-trip is evidence for that earlier release only.

Changed files are listed in the PR Files changed tab. Components include all six
workflow files; shared schedule, BMS/advance freshness utilities; BMS prepared
reads and publication script; box-office prepared reads, canonical tracker/day
adapters and bounded report cache; source/job health and value-change counters;
the existing Firebase metadata timer; CI scope selection, Safari fixture readiness
and Vite warmup; timing text and corresponding parser/API/browser regressions.


## Production disk-headroom follow-up

PR #141's full preview checks passed, but the main repeat
[39363359757](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39363359757)
found a second real infrastructure cause: WebKit test 99 had `ENOSPC` creating its
screenshot directory (`predict.spec.ts:275`). Quality and desktop passed; WebKit
completed 141 tests, failed one on disk I/O, and skipped five existing conditional
cases. The final gate correctly failed. This was not a PNG/content assertion
failure. Removing all cleanup had been too aggressive for variable hosted-runner
free space; the passing preview did not prove the cold main runner had headroom.

The follow-up `preview/ci-disk-headroom` starts at latest main `365339a` and keeps
all data-source fixes. `scripts/ci-disk-space.mjs` measures available bytes **after**
installation and requires 20 GiB before automatic browser regressions, 30 GiB for
explicit full manual runs. Only when needed, on GitHub-hosted Linux, it removes
known unused CodeQL/.NET toolchains, then Android as the last fallback, stopping
as soon as enough space is available. It cannot delete the repository or clean a
developer/self-hosted machine. Both bytes and free inodes (at least 250,000) are checked. Each cleanup is bounded
and timed; before/after
disk telemetry is retained. Failure to reserve space fails before spending runner
time on tests. Screenshots, failure traces, all assertions and retry policy remain.

Ten regressions cover sufficient-space no-op, minimal cleanup, self-hosted safety,
insufficient space, reporting-only mode, fallback after cleanup errors, larger
manual reservation, inode exhaustion, unknown probes and invalid limits. Actual hosted disk measurements, CI results
and updated runner cost are recorded in the follow-up PR. Production source runs
are not triggered by this CI-only merge.

Main avoids a duplicate browser run only when the latest PR run for the exact
merge-parent SHA completed successfully, from this repository, with both full
core Chromium/Safari jobs and a successful final gate. That gate records the
**tested Git tree hash**; main must match it and the parent's tree exactly.
Targeted-only, failed, skipped, fork or unavailable evidence triggers normal full
browser execution. Quality, unit, rules and production-build checks always run
on main. Manual full dispatch never reuses evidence. Five regression tests cover
this contract, including mismatched tested trees. The main verification summary
links the actual PR run rather than claiming a new browser execution.
