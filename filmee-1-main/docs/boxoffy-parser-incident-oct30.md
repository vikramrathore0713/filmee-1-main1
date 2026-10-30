# Boxoffy source contract incident, 30 October 2026

Base main: `775dce8013f13ada2b1ccb9fe731c0a54726f1d9`; reviewed merged preview
#165. Continuing branch: `preview/boxoffy-freshness-oct30`.

The user supplied the actual production public refresh response. The attempt
completed 30 October at 23:29:01.636 UTC with `parser_changed`, parser category,
and no HTTP failure. The stored Firestore snapshot is correctly preserved:
466,192 tracked seats/tickets and $4,755,251 estimated worldwide ticket value,
checked 29 October at 13:37:14.577 UTC; its US scan is 02:15:56.643 UTC that day.
The current screenshot reports 531,370 / $5.45M and is newer. It is evidence of
staleness, not a replacement for the raw current source contract or an instruction
to type figures into production. The worldwide total includes India.

The latest overseas scheduled run, 41127334374, failed in three seconds with
no job steps or logs. That run collected nothing. This is separate from the
app's real source attempt and its parser failure.

The executor's enforced host policy permits Sacnilk and BMS but not Boxoffy or
FILMEE. The user chose continuing with available access. The public web reader
can read Boxoffy's prose but does not expose the current raw JSON or inline data;
it cannot read FILMEE's API. No proxy or access-control workaround is introduced.

## Safe diagnosis

Previously dozens of separate checks became the same `parser_changed` error.
Add stable contracts for the map, country fields, UK/ANZ coverage, declared
estimates, prices and worldwide reconciliation. Retain only controlled contract
names and bounded field paths through the existing failure/status pipeline.
Raw pages, source strings, credentials, URLs and stack traces are excluded.

All financial checks and source expression restrictions are unchanged. Existing
source fixtures retain exactly their financial observations. Failure scenarios
retain the last-good snapshot and source timestamp. The adapter revision permits
one diagnostic attempt through an old parser cooldown; it never bypasses access
or rate-limit blocks, active leases or validation. Further parser failures keep
the normal backoff, without retry loops. Preview financial writes stay isolated.

Regression testing also exposed an independent refresh-status bug: the public
job discarded the collector's six-hour parser retry window when the failure's
own `retryAfterMs` was zero. It advertised another attempt after thirty seconds
while the collector remained in cooldown. Propagate the actual retry window.
A server-owned adapter revision permits one attempt after a parser update at
both existing lease layers; access, rate-limit and active-job blocks stay intact.

## Verification and next step

The unmodified main's 528 backend regressions passed but did not reproduce the
current contract. Named failures, status readback, snapshot retention, preview
isolation and stripping unsafe diagnostic metadata have regression coverage.
Final command results and preview deployment are recorded in the PR.

This diagnostic change does **not** claim the $5.45M refresh is repaired. A manual
refresh in the deployed preview can return the exact contract/field without
publishing financial data. Use that evidence to repair and replay the source
change before merging the completed fix. No source totals are hardcoded.
