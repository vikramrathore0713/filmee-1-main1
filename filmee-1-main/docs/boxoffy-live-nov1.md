# Boxoffy stale advance repair, 1 November 2026

Reviewed latest main 6a9e0ee and its merged preview #166 before creating
preview/boxoffy-live-nov1. GitHub authenticated identity: vikramrathore0713.

The ordinary production read returns 466,192 tickets / $4,755,251, checked
29 October 13:37 UTC, marked unavailable and stale. Current raw source HTML
and ramayana-map.json were captured directly using the configured HTTP proxy.
Unlike the previous incident, the actual current source contract is available.

Replaying current source on main reproduces parser_boxoffy_worldwide_market_rows
at WT.rows.9.market.source.ireland with ticketPath EU2.IE.t and usdPath EU2.IE.usd.
The earlier repair accepts nested objects but excludes the actual ticket field t.
After recognizing t, the source's worldwide total also exposes its unsupported
Object.values(EU2).reduce((a,v)=>a+v.t,0) / usd sum helpers.

Recognize the short numeric ticket field and interpret precisely the static
Object.values sum pattern. Do not execute callbacks or arbitrary JavaScript.
Require zero seed, two distinct identifier parameters, a single addition of
accumulator and direct record field, bounded unique static object records,
nonnegative finite numbers and the existing expression budget. Reject computed
fields, mutation, duplicate records and unsupported expressions. All existing
market identity, ticket/currency-unit, same-country, overlap, worldwide
reconciliation, lease, access and rate checks remain in force.

The adapter revision permits one repaired parser attempt through the old parser
cooldown at both lease layers. Preview still cannot publish production figures.

The captured data now reconciles to 630,236 tickets and $6,207,772 worldwide
(including India), with a source map scan of 31 October 21:17:52.130 UTC.
Fixtures retain relevant source declarations and the original map dimensions;
financial values are test evidence only and are never hardcoded into runtime.
The source homepage's North America caption rounds to $2,973,362 whereas the
existing per-format rounding yields $2,973,363; the worldwide total is exact.
No rounding policy was changed in this repair.

Production stays unchanged until preview approval. A successful parse is not a
claim that production storage has refreshed. Deployment and verification results
are reported in the preview handoff.
