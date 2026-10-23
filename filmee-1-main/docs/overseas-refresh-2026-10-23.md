# Overseas manual refresh recovery — 23 October 2026

Started from verified latest main `7505e4a1f466ebce4d049b07d6b2f7c75b5c75e2`
after reviewing the merged Google-auth preview. New branch:
`preview/overseas-source-resilience`. Publication uses `vikramrathore0713`.
Main remains unchanged pending preview approval.

## Observed production failure

GET-only checks of the public film API returned a Firestore report checked at
`2026-10-22T23:11:29.497Z`, with US scan `2026-10-22T13:22:37.541Z`,
162,893 tracked seats/tickets and $2,043,262 estimated ticket value. It was marked
delayed/unavailable. The public manual-refresh status independently returned
HTTP 503, `status: failed`, `scopeMatched: true`, completed
`2026-10-23T18:56:03.177Z`, with `failure.code: parser_changed`.

This is independent of GitHub Actions billing. Manual refresh calls the deployed
producer directly; it does not consume Actions minutes. The latest scheduled
overseas run, [39931957788](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/39931957788),
has no executed collection steps. Its check 120342152413 explicitly reports:
“The job was not started because recent account payments have failed or your
spending limit needs to be increased.” That prevents scheduled attempts, but
does not explain or repair the manual parser failure.

## Reproduction and repair

Fresh HTTP 200 responses from `https://www.boxoffy.com/ramayana` and
`https://www.boxoffy.com/ramayana-map.json` reproduce the parser failure on main.
The published worldwide row now references `IN.allTix` / `IN.allUsd`, while the
importer only projected `.tickets` / `.usd`. Its North American intermediate
also uses `CA.canTix` / `CA.canUsd`, adding Landmark to Cineplex. Reusing the old
Cineplex-only binding would undercount even after fixing India's fields.

The adapter now follows each published country row's numeric field references
and the explicit Canadian fields in the North American expression. A bounded
AST projector accepts nonnegative numeric literals, addition and zero-argument
getters returning declarative `this` paths. It verifies numeric units by field,
safe integers, dependencies, recursion, duplicate consumed fields and cycles.
It never executes source JavaScript, calls, assignments or computed properties.
World expression, row totals and independent-currency reconciliation remain
required. Historic reduced captures retain their original legacy contract.

Canada's count/value includes both source chains. Coverage shown remains
Cineplex-only and is labelled accordingly; overlapping cinema counts are never
summed. Landmark's held-seat caveat is retained. No INR figure is manufactured,
converted or substituted for the independent India report.

The captured source reconciles to **233,586 tracked seats/tickets** and
**$2,592,632 estimated ticket value**. North America is 70,679 / $1,314,851;
Canada is 6,851 / $88,789; India's source USD row is 142,810 / $928,743. The US
scan remains `2026-10-23T14:49:01.677Z`, separate from FILMEE's check time.
These are fixture expectations, not hardcoded production figures. Fixtures keep
the exact consumed source declarations and JSON dimensions, omitting unrelated
presentation code and unused feed fields.

The new adapter revision allows the existing once-per-revision recovery after
a parser repair. It does not bypass leases, rate limits, access restrictions,
configuration failures or validation backoff. Successful manual collection
commits the snapshot atomically and clears the failure state. Invalid later data
retains the complete last verified snapshot. Preview manual refresh exercises
the real producer with isolated in-memory financial writes.

## Recurrence and practical limits

Earlier incidents involved US extra dates becoming zero, UK dates covering only
one chain or omitting explicitly undated seats, Australia/NZ aggregate getters,
and a measured-zero market without a separate dollar field. Today's incident
is another change to the page's data contract. Longer retries or repeated manual
taps cannot fix a deterministic parser error; its durable backoff deliberately
limits attempts until a repair or the retry boundary.

Following referenced totals and declarative dependencies reduces repeat code
changes for renamed fields, new counted markets and simple published sums.
Tests cover renamed Canadian/Indian totals, nested getters, historical captures,
malformed expressions, currencies, timestamp separation, manual publication,
preview isolation, parser-backoff recovery, duplicate suppression and last-good
retention.

This is not a promise of permanent immunity to arbitrary source changes. The
public JSON feed currently covers North America; other market data is embedded
in page scripts. A versioned worldwide machine-readable feed would remove this
presentation-code dependency. Automated collection also needs a working
scheduler: GitHub's existing account billing/spending restriction must be
resolved, or an independently authorized scheduler configured. No billing,
cadence, hosting-secret or production-data changes are made by this preview.

## Verification and release

Local box-office, manual producer, collection runtime and preview-boundary
regressions, TypeScript, production build and PWA budgets are checked. Exact
counts and hosted preview verification are recorded in the PR.

After preview approval, merge this branch into latest main, wait for the
matching production deployment, then run the existing one-film manual refresh
and independently read the public API. Require a new check time, cleared failure
flag and source parity; a passing fixture alone is not a production refresh.
