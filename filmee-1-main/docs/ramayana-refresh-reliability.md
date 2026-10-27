# Ramayana advance refresh: 27 October 2026

Started from latest main `9113887541a8e6750482617cff70776645d19885`
(last merged preview: all-language daily collections, PR #161). The old, open
publication-recovery preview #110 addresses an unrelated October 14 catalogue
change; its commits are retained. This repair uses
`preview/ramayana-refresh-reliability`. The user explicitly requested fixing both
reports and publishing to main; publish through `vikramrathore0713`.

## Reproduction

Production overseas had a 26 October capture: 340,244 tracked seats/tickets and
$3,562,227 estimated value. An ordinary prepared read started the existing
background producer, which failed with `parser_changed` and preserved that
snapshot. The actual 27 October page has US independent cinemas, expanded
Australia/NZ coverage, Philippines and Africa, a numeric Sweden fallback, and
source-modelled Odeon/Village additions. Those additions appear in the worldwide
rows and must not be dropped or counted twice.

India was last successfully checked at 18:01 UTC, with the 17:30 UTC live
observation of 13.8689107 crore / 258,519 tickets. It was still labelled fresh
because the dedicated importer only considered the two twelve-hour catalogue
slots and had no prepared-read recovery. A fresh public-source check found
14.0620338 crore / 262,304 tickets, as of 22:30 UTC. Sacnilk works; the independent
TrackTollywood provider had also broken after adding an ATP column and renaming
its Tickets tile. Its independently validated current report is 12.90 crore /
239,199 tickets / 6,124 shows, as of 18:28 UTC. Provider bundles remain separate;
only comparable opening-day INR observations participate in existing selection.

## Repair

* Read Boxoffy's declarative arithmetic and zero-argument, single-return numeric
  helpers from Acorn nodes. Only bounded numbers, noncomputed own fields, addition,
  multiplication, numeric `|| 0`, known boolean branches and `Math.round` are
  supported. No source JavaScript is executed. Duplicate declarations, cycles,
  statements, arguments, computed access and nonfinite/negative values fail.
* Reconcile independent US counts, country rows, modelled additions and the
  worldwide roll-up exactly. Estimated-chain names/helper names need no allowlist.
  Preserve GBP/AUD values and the source's own USD equivalents. Clearly label
  source estimates; never assign them to counted dates or cinema/show coverage.
  The current UK/NZ partial date tables do not represent national totals.
* Select India table cells by unique semantic headings, allowing extra or moved
  presentation columns. Film, date, summary, counts and gross checks still apply.
* Give Ramayana India a thirty-minute freshness window and bounded production
  prepared-read recovery, using the existing transactional leases and source
  transport. Its public job is independent of unrelated collection refreshes.
  Preview and artwork reads do not write financial data. The client rechecks
  delayed India reports after thirty seconds, preserving selected languages.
* Advance the overseas adapter revision once to permit recovery from the old
  parser incident. Active leases, access/rate-limit backoff and last-good data
  retention are unchanged.

The captured overseas contract reconciles to **397,803 tracked seats/tickets and
$4,139,292 estimated ticket value**, source US scan 27 October 15:50:31.741 UTC.
Regression fixtures are captured public contracts, not production constants.
The worldwide report includes India; it must not be added to the independent
India INR report. Source-estimated seats and ticket values are not paid revenue.

## Verification and limits

Backend regressions, browser/PWA checks and independent deployed preview/production
readbacks are recorded in the PR. A parser replay alone is not publication.
Production must independently show the recovered observations with failure flags
cleared after deployment.

Recovery works while reports are visited and rechecks them after thirty minutes.
The existing twice-daily GitHub schedule is retained, but the repository's Actions
jobs are billing-blocked. Without visitors, uninterrupted scheduling requires
restoring Actions or configuring an authorized external scheduler. No billing
settings or paid services are changed here. A future incompatible source contract
can still require an adapter change; invalid financial data is never silently
published to satisfy freshness.
