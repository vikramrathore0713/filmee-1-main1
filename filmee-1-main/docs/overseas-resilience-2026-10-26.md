# Overseas refresh resilience — 26 October 2026

Base: latest main `7c49d4e793458aa3978683c69dbe6d1bab950461`.
Branch: `preview/overseas-adaptive-source`.
Publication identity verified through GitHub: `vikramrathore0713`.
This is a preview; production code and financial observations await approval.

## Actual failure

The production public API returned `stale: true`,
`overseasAdvanceUnavailable: true`, and a report checked at
`2026-10-25T06:42:20.636Z` (US scan `2026-10-25T02:39:18.252Z`):
287,567 tracked seats/tickets and $3,177,447 estimated ticket value.
The public refresh-status read reported `parser_changed`, completed at
`2026-10-26T11:06:02.380Z`. The existing deployed preview reproduced that
failure through its isolated real producer.

Today's captured Boxoffy JSON and HTML parse successfully against the old
November 5 metadata. Using the actual current TMDB response reproduces the
failure at the release-date identity check: TMDB's primary date is now November
4 (US theatrical previews), while Boxoffy's release date is November 5.
TMDB's regional release records independently confirm November 5 as India's
theatrical release. This incident is not caused by a new market.

The producer now includes `release_dates` in the existing metadata request.
It requires the same film ID/title and either the matching primary date or
an exact same-year Indian limited/wide theatrical release record. A premiere,
digital release, wrong country, different year, or unverified date cannot
satisfy that check. Source identity retains the independently verified November
5 date; no broad date tolerance or hardcoded financial replacement is used.
Failures of that check now carry `source_release_mismatch` rather than the
ambiguous parser code.

## Resilience to additive source changes

- Read each referenced country declaration across separate inline scripts.
  The worldwide roll-up's rendering function may be renamed; its financial
  expression and per-market rows must still reconcile exactly.
- Discover UK `*Gone` chain components instead of maintaining a four-chain
  list. Every component must be a literal nonnegative safe integer; all declared
  components must sum to the headline. Cineworld dates remain separately scoped.
- Allow the country table to grow beyond its old 24-row ceiling, with bounded
  parsing up to 250 source rows and 260 report regions. New country coverage
  uses the source's published USD value; it never mixes local currencies.
- Continue ignoring unused annotations and presentation functions without
  executing them. Duplicate identities, ambiguous expressions, bad money,
  inconsistent totals and source-clock regressions still retain last-good data.

The repaired adapter revision permits the existing one-time recovery from the
old parser cooldown. It preserves active leases, successful cooldowns and source
rate/access backoff. Tests cover today's actual capture, renamed render code,
separate-script country additions, 30 additional markets and an additional UK
chain, plus rejection of invalid variants.

## Freshness and scheduler availability

The most recent scheduled overseas run, `40306668505`, had no executed steps.
Check `121517353298` says: “The job was not started because recent account
payments have failed or your spending limit needs to be increased.”

Production financial reads can now retain a background recovery for an overdue,
stored standalone overseas report. Overseas checks become overdue after 30
minutes. The response returns saved figures immediately; the existing visible
client rechecks delayed figures after 30 seconds. The background producer clears
the prepared read cache on completion. Per-instance coalescing and the existing
durable manual/collector leases, cooldowns and backoff bound work across callers
and instances. Artwork requests, fresh reports, other film collectors, previews
and development reads never start this production recovery.

The existing twice-daily schedule is unchanged. Recovery while visited works
without GitHub Actions, but no visitors plus blocked scheduled jobs still means
no unattended checks. Restoring GitHub billing or provisioning an independently
authenticated scheduler is necessary for unattended guarantees. No source can
promise newer observations than Boxoffy has actually published; check time and
US scan time remain distinct.

No scraper can safely promise to accept arbitrary future changes to another
site's contract. A versioned worldwide feed from Boxoffy would remove the
remaining presentation-code dependency. This change handles the tested additive
changes without silently accepting unverified or partial financial totals.

## Validation

Exact test counts and hosted preview evidence are recorded in the pull request.
The real live producer validated 323,144 tracked seats/tickets and $3,423,339
estimated worldwide value, with US scan `2026-10-26T02:25:42.375Z`. Captured
expectations are regression evidence, not production replacement data.

After approval: merge into the latest main, confirm the matching production
deployment, refresh the selected overseas film and independently read the public
API to verify a new successful check and source parity.
