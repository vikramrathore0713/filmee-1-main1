# Ramayana manual refresh: renamed count column, 29 October 2026

Base main acbc5c22799ef8c67648b9f60800176a0c3a9fde; reviewed merged preview #163.
That patch repairs Advance-list routing. This follow-up addresses the separate
provider failure behind the user's retained 15.3-crore observation.

## Actual source failure

Ordinary HTTPS reads of the registered Sacnilk live tracker and First Day report
returned HTTP 200 at 11:37 UTC on 29 October. Unmodified main parsed the live
observation but rejected the report with **Advance report total missing**.
Every count heading changed from Tickets to **Tickets booked**. The old dates-table
recognizer therefore found neither its Total nor its dated row. Rejecting the
provider as a whole retained the older verified figures.

Captured source observation: 29 October 10:30 UTC / 4 PM IST, 15.9495823 crore
including blocked seats, 13.1297637 excluding blocked seats, 307,070 tickets and
6,476 shows for 5 November only. The separate article rounds gross to 15.95 crore
and tickets to 3.07 lakh. Preserve each observation's precision and timestamp.
The user's 15.96 was not in these responses and is not typed into production.
Future refreshes consume the then-current verified source response.

Fixtures retain real data-bearing HTML/JSON after removing non-data assets.
Replaying full captures and trimmed fixtures yields the same verified record.
Fixtures are regression evidence, never production fallback figures.

## Repair

Normalize the explicit Tickets booked heading to the existing Tickets meaning
across report sections. Reject duplicate semantic columns and unknown count
labels. Movie/release/currency/scope/clock validation remains unchanged. No new
provider, paid service, dependency, schedule or UI change.

The now-executable tests from #163 expected a private field omitted by
publicBoxOfficeData. They now assert the public validated source status and the
same financial records; routing, financial and isolation assertions are retained.

## Verification

528 box-office regressions, 185 collection regressions, TypeScript, production/PWA
build budgets and diff checks passed locally. Captured-source cases cover full
precision versus rounded reports, report sections, production/preview manual
refresh, prepared readback, unknown/duplicate headings and last-good retention.
The original responses reproduced the failure before the parser edit.

Source reads were live. Database tests use captured responses and a transactional
in-memory store. Production India/overseas API readback is NOT verified: the
enforced executor destinations include Sacnilk/BMS, not FILMEE/Boxoffy; hosted
Actions still fail before runner execution. Deployment/commit evidence is recorded
in the PR. Deployment alone is not evidence of a new production collection.
