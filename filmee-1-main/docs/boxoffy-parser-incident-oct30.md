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

## Observed failing contract and repair

The user's deployed preview attempt completed at 23:57:03.767 UTC with
`parser_boxoffy_australia_counts` / `australia_counts`. The failing check ties
Australia's national tickets to a complete Event/HOYTS date breakdown and its
operational coverage fields. A one-ticket lag in the captured dated sample
reproduces that exact code before the repair, without changing national figures.
The current raw response remains unavailable; the precise failing member of
that combined check is not independently known.

Separate the scopes. A national headline can include more chains/dates than the
sample. Preserve its source-published AUD and USD values, subject to the existing
complete worldwide market/currency/estimate reconciliation. A known chain ticket
sum exceeding the national count still fails. Do not publish the partial date
sample as a national total, assign its remainder, or invent coverage. Omit shows
and cinemas when that sample cannot be verified. Existing frontend types and
rendering already support both coverage counts being absent. Legacy contracts
without a worldwide roll-up still require complete chain reconciliation.

The adapter revision permits one attempt after this repair through both existing
parser cooldown layers. Access/rate-limit/active-job blocks remain protected.
Regression cases cover lagging dates, missing operational fields, financial
contradictions, unchanged totals and strict optional-coverage validation.

The $5.45M live refresh must still be verified in the deployed preview before
merging. No source totals are hardcoded; regression fixtures retain their own
historical national and worldwide figures.

## Expanded worldwide table

The next actual preview attempt completed 31 October at 01:09:53.915 UTC.
It passed Australia and reached `parser_boxoffy_worldwide_market_rows`. Map
totals, source constants, the principal country rows and their expressions
therefore passed; the remaining failure concerns additional table rows.

The previous reader required those rows to reference a named country object.
An explicit `['Singapore', 0, 0]` row reproduces the exact reported failure on
the prior commit. Accept source-published numeric rows and bounded scalar
declarations, preserving explicit zero versus unavailable values. Use stable
label-derived IDs for rows with no country object, without a new country
allowlist. Country-object rows retain their unit/reference checks. The raw current
response is still unavailable, so this replay is a matching contract regression,
not a claim of a newly captured live page.

Reject missing, string, fractional or negative counts, unavailable/nonpositive
money for nonzero tickets, ambiguous IDs, duplicate labels, foreign country
references and unreconciled totals. Source-executed code is never evaluated.
Exact US/Canada rows under North America, or Australia/NZ rows under their
combined parent, must match the independently parsed country observations.
Verify those display rows without counting their parent contribution twice.
Any worldwide total that double-counts them still fails. A numeric remainder
is accepted only when explicitly published and included in the world totals.
Additional failure locations now include the row index and a sanitized market ID.

The same preview branch keeps all earlier repairs. Its next adapter revision
permits a single repaired-source attempt, retaining access/rate/lease safeguards.
Final tests, preview result and eventual production verification belong in #166.

## Ireland row and declarative accessors

The next actual preview attempt completed at 01:29:57.138 UTC on 31 October:
`parser_boxoffy_worldwide_market_rows`, field
`WT.rows.9.market.source.ireland`. Its preserved snapshot remained $4,755,251
with 466,192 tickets, verified on 29 October. This is an unsuccessful refresh;
no current live-source figure has yet been verified in this environment.

The country projection and final reference checks previously inspected only a
direct `IE.tickets` expression, while the numeric reader already understood
`IE.tickets || 0`, unique scalar aliases and pure zero-argument single-return
helpers. An adapted historical fixture with the first form reproduces the
reported Ireland-row error on 2c02366. Normalize those declarative wrappers at
both reference checks, without executing source code, broadening units or
inferring absent data. Preserve country IDs, exact worldwide reconciliation,
zero versus unavailable values and rejection of foreign references, duplicate
countries, cycles, arguments, mutation and computed access.

The current Ireland source expression is not independently captured. The replay
proves the repaired class of parser inconsistency, not its exact live syntax.
If the live attempt still rejects that row, controlled `check`, `ticketShape`
and `usdShape` categories now distinguish invalid counts/value, duplicate market,
and unsupported reference forms. Raw source code, values and exception messages
are excluded from these failure diagnostics. Parser classification and backoff
are preserved; `check` deliberately avoids the runtime's legacy `reason` field,
which carries a failure code for other adapters.

Manual-refresh integration regressions exercise the normalized country reference
alongside a lagging Australian dated sample and a new numeric market. Production
mode atomically stores the verified snapshot; preview validates without writing
production observations. Both layers allow one repaired-adapter attempt through
the previous parser cooldown and retain all other cooldown/lease restrictions.

## Confirmed reference-check failure and nested market projection

The deployed 7a36075 attempt completed at 01:58:00.073 UTC, still rejecting
Ireland row 9. Its new diagnostics report `check: market_reference`, with both
`ticketShape` and `usdShape` equal to `member`. The row's numeric ticket count
and USD value have therefore already passed validation. It is not a timeout or
an invalid-number failure. A direct core-country reference under the wrong label
must remain invalid; the independent market reader also incorrectly assumes
that additional countries can only be top-level variables.

An adapted historical fixture using `EXTRA.ie.tickets` / `EXTRA.ie.usd` at
row 9 reproduces every reported diagnostic on 7a36075. Project complete static
object paths, requiring ticket/USD units under the identical country object.
Reuse the existing bounded literal/getter reader for the referenced fields;
do not execute source scripts. Use canonical label-derived IDs for these grouped
markets, prevent duplicate object contributions and require exact worldwide
ticket and currency reconciliation. Different countries under one container
are independent records. Wrong-parent currency, wrong units, computed fields,
duplicate countries/properties, absent values and unsafe getters still fail.

The precise current public variable names are not captured. Bounded static
`ticketPath` / `usdPath` diagnostics now retain those public field references
if another reference check fails; no numeric values or source bodies are exposed.
The actual live-source refresh remains pending after deployment.

Sacnilk and Boxoffy already share `requestSource`, provider access/rate protection,
transactional publication, manual refresh and last-good retention. Sacnilk's
catalogue uses a source JSON response containing labelled HTML. Its India live
adapter has an existing free/basic extraction path where direct access fails.
Boxoffy's observed HTTP-success/parser failure is after transport; copying that
extraction route cannot repair rejected data references and adds an unnecessary
service dependency. The repair belongs in Boxoffy's source adapter. The public
Boxoffy page currently confirms that scan-file reloads do not cause new scans;
FILMEE must distinguish its own check time from the provider's scan time.
