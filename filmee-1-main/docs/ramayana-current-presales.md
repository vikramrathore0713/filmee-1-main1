# Ramayana stale advance-booking correction — 20 October 2026

Base main `b337aee80a44a88cbf9f8823453821d829501071`; reviewed the merged
`preview/ci-disk-headroom` before creating `preview/ramayana-current-presales`.
Other unrelated open previews are retained. Publish/merge uses vikramrathore0713.

## Reproduction and actual source evidence

Production's public API captured at 08:44 UTC still published 47,765 seats/tickets
and $898,284 estimated value. The overseas job recorded a parser failure at
05:15 UTC, retained the last verified snapshot and entered six-hour parser
backoff. A real producer retry returned that classified cooldown, not new data.
An old workflow-run attempt misleadingly exited green on cooldown; current main's
publication script already rejects cooldowns carrying failures.

Read-only Actions audit run 39342368488, attempt 2, artifact **12250924252** captured
HTTP 200 Boxoffy HTML and JSON at 08:44 UTC. Replaying those actual responses on
main fails at `boxoffy.js`'s UK date reconciliation. After that is repaired,
the published Australia/New Zealand roll-up also needs support:

* UK dates total 5,517; Cineworld's headline is 5,542. The source explicitly
  discloses 25 undated Ilford tickets. Showcase's 487 modelled seats are also
  outside the Cineworld date table. The total is 6,029, not the sum of dated rows.
* Boxoffy now uses `AU.anzTix` / `AU.anzUsd` getters for Australia plus New Zealand.
  Australia alone remains 4,922 / A$126,955 ($83,790 source USD equivalent).
  New Zealand is 259 / NZ$6,943 ($3,894 source USD equivalent).
* The JSON US basis now includes every published date, 4–12 November. All nine
  dates and their original seat/show counts are retained.

The repaired replay reconciles **58,597 / $1,081,248**, matching the supplied image:
North America $859,584; UK $107,869; Australia $83,790; NZ $3,894; Germany $26,111.
These are source estimated ticket values, not confirmed paid revenue. The US
source scan is **2026-10-20T03:00:56.282Z**; the audit/check time is separate.
Figures are regression expectations from the captured source, not production
constants or manually patched database values.

## Safety and recovery

Only the explicitly disclosed UK undated remainder is accepted. Its exact gap
must match the source note; missing/altered disclosures and inconsistent totals
still fail. Dates are kept unchanged and labelled partial; nothing is allocated
to days or modelled by FILMEE. Existing complete and Cineworld-only date contracts
remain supported.

Australia/NZ getter ASTs must be exactly zero-argument sums of their two validated
country fields. No source getter or JavaScript is executed. Calls, computed
access and incorrect currency additions are rejected. Source USD equivalents are
used verbatim; NZ local dollars are not added to USD or AUD. NZ is an independent
existing-contract USD region; the combined source row is reconciled once, without
double counting. No visual design, navigation or currency contracts change.

A durable adapter revision allows **one** attempt after a deployed repair of a
parser incident. It cannot bypass an active lease, source-access/rate-limit,
configuration or validation cooldown. The revision is recorded on claim, so a
failed repair cannot loop. Last-good data, atomic publication, timestamp regression
checks and normal two-minute success cooldown remain intact.

Regression coverage includes the actual captured headline, nine US dates, source
clock versus check clock, independent currencies, undated UK scope, invalid dates,
wrong NZ totals, executable/mis-scoped getters and notes, once-per-revision
recovery, blocked-source backoff and active-lease protection. The real isolated
producer and prepared database reader are exercised together using captured
source responses, including duplicate suppression and recovery of the failure
flag. The refresh script now logs published estimated value/currency alongside
its existing database round-trip evidence.

Exact-head hosted checks, deployment, actual production write/readback and final
commits are recorded in the PR. A successful fixture replay is not itself a live
database publication. Production recovery must run after deployment and its
public readback must confirm the new figures and source timestamp.

20 October, 22:05 UTC: a later source update adds Netherlands (1,546 tickets,
$24,321) and Sweden (a measured zero). Sweden declares `SE.tickets: 0` and
publishes `['Sweden', SE.tickets, 0]` in its worldwide rows; it intentionally
has no `SE.usd` declaration. The previous importer required every new market to
have that separate money declaration, so it rejected the complete page and
retained the prior $1,159,397 observation after Refresh. The repaired parser
accepts this explicit row-level $0 only when that same market's ticket count
is zero. It still rejects nonzero unpriced counts, absent or contradictory
money, mismatched references and executable expressions. Countries and totals
must still reconcile exactly. The captured update reconciles to 85,891 tracked
seats/tickets and $1,270,957; the US scan clock is unchanged while other markets
have updated, so the existing check-time tie-break applies.

The overseas adapter revision is now `boxoffy-zero-market-2026-10-20`, enabling
one existing parser-repair retry despite the old parser cooldown. Active leases,
provider access/rate-limit backoff, financial validation, normal two-minute
success cooldown and failed-refresh data retention remain intact. No paid
service, key, schema, currency or source-branding changes are introduced.
