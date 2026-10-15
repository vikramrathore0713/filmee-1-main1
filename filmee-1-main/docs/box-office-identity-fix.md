# Box-office artwork and released-film identity

## Confirmed causes

Prahaar's tracker uses `Prahaar - The Ujjwal Nikam Story`. The old matcher discarded a single-word base title before fetching release dates. It also required stronger credits for ordinary premiere-date differences. Artwork matching ran after linked booking articles using an overview deadline which could already have expired. A missing poster could therefore persist even while financial imports succeeded.

Hindi retained `sacnilk-advance-Avengers_Endgame_Encore_2026`, while the regular 2026 rerelease collection identity `sacnilk-14127` existed in English. The importer only joined a booking tracker to collection rows inside the selected language. The UI then trusted the retained `advanceOnly` flag after release, showing booking fields with no verified Hindi headline instead of the released-film collections.

## Changes

- `match.js`: version 3 matching admits a complete title prefix with an independently verified release within two days. Release-year labels are ignored; sequel/chapter numbers remain significant. Ambiguous candidates still fail closed. An explicitly labeled rerelease may reuse original-film artwork only with three shared cast members; its 2026 financial identity and release date remain separate.
- `upcoming-source.js` and `released-collections.js`: discover the collection URL using the tracker's own slug convention, then verify canonical URL, source ID, full normalized title and exact source release date. Promote the existing route to collection mode, preserve booking identities and clocks, and refresh this collection page during subsequent hourly imports. Previously published collection failures retain the last good figures and report a partial refresh; a collection page that has never published is treated separately.
- `catalog-store.js`: public reads can join an advance alias to its already verified counterpart in another language's prepared catalogue. Runtime discoveries work without a seed entry, and duplicate language listings of the same source identity are coalesced. This reads current stored records and never writes the database or invents a new financial timestamp.
- `artwork.js`, `api/box-office.js`, `useBoxOfficeArtwork.ts`, `BoxOfficeHero.tsx` and `BoxOffice.tsx`: missing posters recover through a separate, cached metadata request for visible artwork. TMDB delays cannot block prepared financial reads. Poster recovery preserves the source title and all financial data. Image failures reset when a new poster arrives.
- `boxOfficeService.ts`: a past release date takes precedence over a stale advance-only display flag. Advance sales remain a separate section for released films.

## Sources, schedule and recovery

Sacnilk's canonical movie page supplies collections; its tracker and dated articles supply booking observations. They have different scopes and publication clocks and must not be substituted for each other. Live captures on 14 October verified the Avengers 2026 rerelease at ₹44.04 cr worldwide, ₹37.12 cr India net, ₹44.04 cr India gross and ₹0 overseas. These values are regression evidence, not overrides of future live imports.

The hourly GitHub Actions cadence remains minute 17 UTC (minute 47 IST), with separate language batches and bounded source concurrency. Source figures that have not changed are valid observations. A future source publication cannot be guessed; retained data keeps its original observation time. Previously confirmed source failures remain visible as partial. Preview validation and artwork reads never import into the production database.

TMDB provides artwork only. Source title extensions and rerelease cataloguing remain possible sources of ambiguity. Missing release dates, insufficient rerelease cast evidence, source layout changes, authentication issues, throttling and deployment/database outages can still prevent a match or refresh. Financial imports remain usable without artwork. The deployed preview identity checks confirmed Prahaar → TMDB 1081010 and Avengers → TMDB 299534, each with a real poster path. Avengers uses Sacnilk 14127 for its 2026 collections. External catalogue changes can still make a later artwork match unavailable.

## Verification

Regression coverage includes Prahaar-style subtitles, two-day release differences, wrong-year and numbered-sequel rejection, explicit rerelease credits, ambiguous candidates, current cross-language collection joins, import promotion, last-good retention, metadata-only recovery and poster image replacement. Run `npm run test:box-office`, the box-office UI tests, `npm run typecheck`, and `npm run build:verify`. `scripts/check-box-office-identity.mjs` verifies the deployed preview against the stored Hindi routes and live server-side artwork matches without database writes.

Local verification: 240 backend regressions, 43 UI/cache regressions, four Chromium browser checks (mobile/desktop, dark/light), TypeScript, production build and PWA budgets. Browser layout tests use controlled image responses; the deployed preview identity check separately verifies actual TMDB poster paths.

Preview source validation on commit `5cc0d54e2819f570ce3db1abcfd237e59ef579ea` passed all 18 batches across six languages on the first attempt (run 38647835684). Known historical VIBE/Daayra/Resident Evil articles and Citylights geographic sections remained explicitly flagged as partial details; current financial validation passed. Tamil Avengers live booking tracking remains inapplicable because its tracker currently offers English/Hindi only.


## Production publication recovery

The first main publication was deployed successfully, but its workflow exposed two confirmed recovery failures. Hindi's three imports met a background recovery lease with 111–113 seconds remaining; the workflow stopped because it refused retry delays over 60 seconds. The driver now waits for the existing two-minute lease in bounded chunks, renews its identity, and retries without bypassing the lock.

A Telugu Jailer summary had a later fetch time than the shared full report, although both represented the same source observation and figures. The reader falsely marked its prepared report as delayed. `newestReport` now prefers complete tables over a matching compact observation, comparing source clocks and canonically ordered content. Different figures or source observations still retain freshness precedence.

The release-transition regression also covers collection records arriving through a promoted tracker while the same film appears in its regular listing. Collection record IDs and daily rows remain intact; only actual booking rows receive booking IDs, and the listing remains authoritative for headline totals.

The recovery preview starts at main commit `1d8da8895927c1f8e041785c7034068203b1bb31`. Its live checks include the four prepared report reads against the shared stored data without production writes. Local coverage is now 245 backend regressions, plus the previously passed 43 UI/cache and four browser checks.
