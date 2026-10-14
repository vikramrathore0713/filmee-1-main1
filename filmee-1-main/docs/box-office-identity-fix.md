# Box-office artwork and released-film identity

## Confirmed causes

Prahaar's tracker uses `Prahaar - The Ujjwal Nikam Story`. The old matcher discarded a single-word base title before fetching release dates. It also required stronger credits for ordinary premiere-date differences. Artwork matching ran after linked booking articles using an overview deadline which could already have expired. A missing poster could therefore persist even while financial imports succeeded.

Hindi retained `sacnilk-advance-Avengers_Endgame_Encore_2026`, while the regular 2026 rerelease collection identity `sacnilk-14127` existed in English. The importer only joined a booking tracker to collection rows inside the selected language. The UI then trusted the retained `advanceOnly` flag after release, showing booking fields with no verified Hindi headline instead of the released-film collections.

## Changes

- `match.js`: version 3 matching admits a complete title prefix with an independently verified release within two days. Release-year labels are ignored; sequel/chapter numbers remain significant. Ambiguous candidates still fail closed. An explicitly labeled rerelease may reuse original-film artwork only with three shared cast members; its 2026 financial identity and release date remain separate.
- `upcoming-source.js` and `released-collections.js`: discover the collection URL using the tracker's own slug convention, then verify canonical URL, source ID, full normalized title and exact source release date. Promote the existing route to collection mode, preserve booking identities and clocks, and refresh this collection page during subsequent hourly imports. Previously published collection failures retain the last good figures and report a partial refresh; a collection page that has never published is treated separately.
- `catalog-store.js`: public reads can join an advance alias to its already verified counterpart in another language's prepared catalogue. This reads current stored records and never writes the database or invents a new financial timestamp.
- `artwork.js`, `api/box-office.js`, `useBoxOfficeArtwork.ts`, `BoxOfficeHero.tsx` and `BoxOffice.tsx`: missing posters recover through a separate, cached metadata request for visible artwork. TMDB delays cannot block prepared financial reads. Poster recovery preserves the source title and all financial data. Image failures reset when a new poster arrives.
- `boxOfficeService.ts`: a past release date takes precedence over a stale advance-only display flag. Advance sales remain a separate section for released films.

## Sources, schedule and recovery

Sacnilk's canonical movie page supplies collections; its tracker and dated articles supply booking observations. They have different scopes and publication clocks and must not be substituted for each other. Live captures on 14 October verified the Avengers 2026 rerelease at ₹44.04 cr worldwide, ₹37.12 cr India net, ₹44.04 cr India gross and ₹0 overseas. These values are regression evidence, not overrides of future live imports.

The hourly GitHub Actions cadence remains minute 17 UTC (minute 47 IST), with separate language batches and bounded source concurrency. Source figures that have not changed are valid observations. A future source publication cannot be guessed; retained data keeps its original observation time. Previously confirmed source failures remain visible as partial. Preview validation and artwork reads never import into the production database.

TMDB provides artwork only. Source title extensions and rerelease cataloguing remain possible sources of ambiguity. Missing release dates, insufficient rerelease cast evidence, source layout changes, authentication issues, throttling and deployment/database outages can still prevent a match or refresh. Financial imports remain usable without artwork. Live preview verification must establish the actual TMDB IDs/posters; unit fixtures alone do not confirm that external catalogue state.

## Verification

Regression coverage includes Prahaar-style subtitles, two-day release differences, wrong-year and numbered-sequel rejection, explicit rerelease credits, ambiguous candidates, current cross-language collection joins, import promotion, last-good retention, metadata-only recovery and poster image replacement. Run `npm run test:box-office`, the box-office UI tests, `npm run typecheck`, and `npm run build:verify`. `scripts/check-box-office-identity.mjs` verifies the deployed preview against the stored Hindi routes and live server-side artwork matches without database writes.
