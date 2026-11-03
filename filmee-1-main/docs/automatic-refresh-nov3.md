# Automatic collection failures — 3 November 2026

Base: latest main a658c396509f2d643084117beec764f1a5240ebe. Reviewed merged
preview #167 and its successful live production verification first. New branch:
preview/automatic-refresh-nov3. Publish actor: vikramrathore0713.

The user explicitly chose 10:00 and 22:00 UTC. All three scheduled workflows
and the shared application cache/due boundary now use those UTC slots. Calendar
release eligibility and existing history partition timezones remain unchanged.
GitHub schedule dispatch is best effort: the latest runs started hours after the
old 04:30/16:30 UTC targets. This change cannot guarantee an exact runner start.

## Actual failures and changes

- BMS run 41725654624: tracker job succeeded. Catalogue refreshed 47 verified
  films, withheld 38 identity/date mismatches and failed only Scene (1402181)
  with source_count_abnormal_increase. Keep the original spike threshold and
  decrease guard. Only a spike triggers one different-city detail-page read,
  using the existing free/basic route and full title/release/credits checks.
  Publish the increased count only if the second event, release, exact count
  and observation clock match. Retain bounded confirmation provenance with the
  listing. A local live fetch with an in-memory older fixture verified 265K+
  on both Chandigarh and Mumbai. It did not read or write production credentials.
  One revision permits the repaired spike validation to run through its old
  cooldown; decrease, access, rate and active lease blocks remain protected.
- Box-office run 41726052587: collection detail parsing fails for Prahaar,
  Jailer and others. Current DOM joins `Overseas₹3.03 Cr9.8% of worldwide`;
  the numeric unit cannot match `Cr` adjacent to a digit. Preserve child text
  boundaries in stat cards. Captured Prahaar/Jailer numeric fixtures reproduce
  the old failure and pass with unchanged values after the repair.
- Missing historical day tables remain visible as archive warnings. A verified
  past-day article marked Final is authoritative for that day's completion even
  when its overview labels it At release. Preserve its last complete tables.
  Today's/nonfinal/unverified days remain required. Optional detail warnings no
  longer fail a complete required refresh; all required partial failures stay red.
- The independent Ramayana INR step was skipped even with always(): its step
  env overrides REFRESH_TARGET to ramayana, making its own catalogues condition
  false. Select that condition from dispatch inputs/event instead of the
  overridden step env, preserving independent INR collection after partial runs.
- Overseas run 41725836765: parser cooldown at country_numbers / IN.d2Tix.
  Support digits in explicit ticket/USD unit field names (d2Tix/d2Usd), retaining
  strict unit matching and getter restrictions. Increment the parser revision.
  Preview overseas validation no longer tries to verify a production database
  write it is explicitly forbidden to perform. Production round-trip verification
  remains mandatory.
- Preview workflow endpoints now target this branch and accept only its exact
  repository/workflow/ref identities; BMS preview jobs run only on explicit
  dispatch. Production incidents are never created from preview runs.

## Remaining live-source evidence

The current Boxoffy raw feed is internally inconsistent: map/byDate totals are
195,855 tickets, 16,891 shows and 2,120,351 seats; its byFmt and byLang dimensions
sum to 194,818 tickets, 16,810 shows and 2,110,625 seats. Do not fabricate missing
formats/prices/languages or publish an unreconciled financial snapshot. The parser
continues rejecting that response and retains last verified figures. This is a
provider-data blocker independent of the repaired IN.d2Tix field rejection.

The regular run also reports database_import on Hindi batches 1/2. A fresh local
Hindi batch-1 replay against in-memory storage, with undefined-field validation
and current public report baselines, succeeds with 155 films. This does not prove
production database recovery. Existing required parser/source failures remain
visible; preview results and any production recovery must be reported honestly.

Validation and deployment evidence are included in the PR and final handoff.
No main change or scheduled production activation until preview approval.

The first preview dispatch caught an additional deployment race: BMS and overseas
contacted the new branch while Vercel returned an HTTP-200 HTML building page.
Both now gate on the exact commit's Vercel status before collection, with bounded
waiting and terminal deployment failure handling. Box office already had a gate.
Local checks pass: 615 box-office regressions, 196 collection/BMS/workflow checks,
TypeScript and the production/PWA build contract. Collection fixtures use a single
worker and 15-second test deadline to accommodate local runner CPU contention;
workflow HTTP/lease/source deadlines are unchanged.

Further current-source repairs:
- Sacnilk's language/format table is now a labelled matrix with Language, Total,
  and per-format columns. Read explicit money/count/show cells, keep All India
  and Total out of format contributions, and reconcile per-language and national
  ticket/show counts. Preserve published rounded money rather than invent ATP,
  occupancy or blocked-seat observations. A captured Nakhrewaalii Day 2 page now
  supplies all previously missing format rows; malformed/mismatched cells fail.
- TrackTollywood added a separately dated Day 2 panel. Select the exact release-
  day panel, reconcile its own headline and clocks, and never sum the second day
  into opening-day India. Captured and fresh full-fetch verification succeeds at
  Rs 37.11 crore / 949,193 opening-day tickets. TrackTollywood validates while
  Sacnilk currently fails its format-matrix reconciliation; one verified provider
  is sufficient under the existing independent-source selection contract.
- Gated overseas preview run 41736306282 executes the intended source check and
  rejects parser_boxoffy_map_totals, confirming the documented provider mismatch.
  Gated BMS run 41736301255 passes tracker publication; catalogue is independent.

Hosted validation on 085264f executes all 18 source batches and the independent
INR step (which passes), with 10 complete and 8 partial batches. This exposed
rounded matrix ticket counts such as 1.28 Lac: their printed centres do not add
exactly to the finer-format figures. Reconcile the intervals implied by each
printed unit/decimal precision, while plain integer counts and shows remain
exact. Do not adjust any reported figures to force equality. Exact-count mismatch
regressions still fail. The actual Jailer Day 7 and Scene overall captures now
parse successfully. A fresh full INR fetch validates BOTH providers and selects
the newer Sacnilk opening-day observation: Rs 38.27 Cr / 1,006,000 source-rounded
tickets. The earlier deployed India preview refresh returned HTTP 200,
preview:true, unavailable:false at the then-verified Rs 37.11 Cr / 949,193.

Final local validation: 622 box-office tests and 196 collection/BMS tests pass.
The final preview deploy is verified and its INR refresh succeeds. BMS hosted
validation verifies 48 films, including Scene at 265K+ with matching second-city
provenance. Tracker passes. Its bulk catalogue result remains partial because
nine source reads return extractor_http_408 after prewarming. Preview warming
uses per-instance in-memory validation stores, so warm cache entries are not
guaranteed to survive across invocations; the production cache is persistent.
Do not present that preview result as a completely healthy automatic run.
The earlier production Hindi database errors still need production verification
after an approved merge. Current source validation performs no production writes.
