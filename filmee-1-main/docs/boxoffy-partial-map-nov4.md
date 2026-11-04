# Boxoffy partial map price contract, 4 November 2026

Inspected latest main c0d4bffd51291eb0b803ba9df8b142faa0cc4496 and its merged
preview #170 before starting preview/boxoffy-map-nov4. Publish actor is
vikramrathore0713. Production currently returns $6,713,635 / 742,702 tickets,
checked 1 November at 12:06 UTC, with overseasAdvanceUnavailable:true.

Captured current raw ramayana HTML and map JSON. The map headline and dates
reconcile exactly to 195,855 US tickets. Format and language dimensions cover
194,818 of those tickets. The source explicitly defines blendedATP(): sum each
known format's sold tickets times its published format price, divided by measured
format tickets. The default atpNow() returns that blend; the source's headline
rounds full map tickets times that price once. The old adapter wrongly required
complete format/language coverage before applying any financial calculation.

Recognize the exact source AST for the declared blend and default pricing
function, plus the render's atp/usSold/usUsd declarations. Comments and formatting
are ignored; changed arithmetic, executable additions, duplicates or changed
headline bindings fail. This is a narrow source-contract recognition, not source
JavaScript execution or a generic interpreter for loops. Compute its known blend
using the source's metro/format iteration order. Keep map headline, metro totals,
dates, all currency/unit rules and exact worldwide market reconciliation intact.
Over-counted dimensions, mismatched coverage, missing prices or an unsupported
pricing method still fail and retain last-good data.

Leave missing format/language tickets unassigned. Mark both breakdowns as partial
with 194,818 of 195,855 map tickets, independently from complete dates/cities.
Explain the source's price basis on the US row. Do not invent an unknown format,
language, paid-sale count or source scan clock. All historical complete-coverage
contracts keep their previous pricing behavior and observations.

The actual current capture reconciles to 2,464,353 worldwide tickets and
$14,478,665, matching the user's $14.48M screenshot. This worldwide scope includes
India and source estimates; it is estimated ticket value, not box-office revenue.
The source map scan remains 2026-11-03T16:24:06.678427Z; checking it now does not
make its underlying scan newer. No financial total is hardcoded in runtime.

The adapter revision permits one attempt through the old parser cooldown at both
existing lease layers. It does not bypass active jobs, access/rate protection,
other validation restrictions or preview financial isolation. Production changes
require approval of the concrete preview branch; preview validates live data
without writing production observations.
