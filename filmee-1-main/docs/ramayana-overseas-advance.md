# Ramayana overseas advance bookings

Ramayana: Rise of a Legend (Filmee/TMDB movie 656908, 5 November 2026) appears in the existing **Advance** filter. **Worldwide** is the default catalogue headline and booking detail view. The existing Box Office link on the main movie page also shows this prepared total, labeled as estimated advance value. The normal Filmee movie title, poster and detail-page link are used. Boxoffy's shorter source title is not substituted for Filmee's title.

## Source and figures

The importer reads the public `https://www.boxoffy.com/ramayana-map.json` feed and the published literal country/price constants on `https://www.boxoffy.com/ramayana`. Acorn parses only literal values; source JavaScript is never executed. Movie identity, release date, source clock, dimensions and totals are validated before publication. Filmee's existing TMDB integration verifies the metadata; there is no new paid API.

The captured 17 October US scan plus the source's additional US dates and Canada produces 27,464 North American tickets and US$521,286 **estimated ticket value**. The initial verified capture is checked in as a first-load fallback. These are overseas presales, not India net/gross or verified worldwide revenue. No foreign amounts are converted into or added to INR records.

The 18 October worldwide capture is **34,430 tickets / $643,027 estimated ticket value**: North America 27,464 / $521,286, UK 3,466 / $62,012 and Australia 3,500 / $59,729. The published `WT` expression is read through a restricted AST interpreter supporting literals, known data references and integer addition only. Its result and published rows must match those three non-overlapping market components. North America's US and Canadian children are never added again. Currency equivalents come from the source's `UK.usd` and `AU.usd`; local £ and A$ values are never added directly to dollars. No new FX service is used.

The default view shows the worldwide tracked-market total, its ticket count, date coverage and three-market split in dollars. The picker retains North America, US, Canada, Australia and the UK. Country views keep their original currencies. The `regions` array contains alternative aggregate and country views, not rows to sum together. Uncounted markets remain absent rather than being represented as measured zero sales.

Australia is A$90,498 across 3,500 tickets in this capture. The newer full HOYTS coverage is distinguished from the older partial manual count; held seats are not treated as sales. Canadian and Australian minimum/partial-coverage qualifications remain visible. The US date, language, format and top-five-market breakdowns stay collapsed and scoped. Maps, cinema inventories, projections and commentary are omitted.

The UK capture is 3,466 counted tickets / £46,791, across 357 shows at 14 of 101 listed cinemas (1,438 listed shows). The counted dates are 5–7 November, with 1,288, 1,119 and 1,059 tickets. These counts are distinct from the wider uncounted footprint. The UK view uses pounds and labels partial coverage and the assumed £13.50 price. Middle East is omitted until the source publishes data.

The later 18 October UK update raises the published worldwide count to **42,802 / $792,815**, displayed as **$793k**. UK is 11,838 seats / £159,813 ($211,800), across 1,436 of 1,437 shows and 101 cinemas. Its four date totals are 3,906, 2,872, 2,591 and 2,469. The source says UK seat counts can include held seats, which is preserved in the UK and worldwide notes. The updated UK dataset is self-contained: the unrelated older `EU` schedule footprint still lists 1,438 shows. Comparing those independent revisions rejected valid updates and left the saved $643k observation in place. The parser now validates UK coverage, capacity, dates, prices and the worldwide reconciliation without requiring or evaluating the unused `EU` object. The first-load fallback was refreshed through the same real source producer.

The US seat-map timestamp is distinct from Filmee's successful check time. Canada and Australia do not supply a precise scan clock; the UI explains this rather than attributing the US clock to every market.

## Refresh and persistence

The provider runs once in the existing Hindi hourly import's first batch, under the same catalogue lease and storage. It does not run for each language, later batch or page visitor. Public catalogue/detail reads remain prepared-data reads.

The existing top-right **Refresh box office collections** button also refreshes this source on its detail page and in Advance. It is available to guests, shares the existing two-minute cooldown, and preserves saved figures if the source is blocked or fails validation. Preview refreshes use the existing validation store and do not write production financial records.

Newer source revisions win over older HTTP fallbacks; valid newer corrections may decrease counts. A later country-only fallback cannot erase a verified worldwide section. When an old producer re-saves identical country observations with a later check time, the matching complete capture can supply its verified worldwide section; its original check time is preserved. Different newer country figures are never combined with an older roll-up. Historical country-only caches remain readable until fresh data arrives; new producer refreshes require the worldwide total. Client caching retains the complete small report. The movie-page entry reuses `useBoxOffice`, its prepared API and shared cache. On release, an existing matching Filmee collection entry absorbs the overseas report and old route as an alias. Its INR collections remain the headline and bookings sit inside Daily collections.

## Verification

Captured-source tests cover headline reconciliation, mixed-currency separation, coverage, invalid/malicious inputs, live-fetch failure, source revision ordering, catalogue eligibility, old-link continuity, and the actual manual-refresh importer. Browser tests cover guest access, phone/desktop layouts, country selection, breakdowns, manual refresh, saved data after failure, and release-day INR precedence. The live source was fetched and reconciled independently of the fixtures.

The expanded UK fixture reproduces the stale-footprint failure and exercises the real manual importer through persistence. Negative cases still reject inconsistent UK counts and dates. Provider diagnostics distinguish schema/parser failures from transport restrictions, including the classified stage and HTTP status in the existing refresh result; no source bodies or credentials are logged.

A validated overseas observation explicitly sets `overseasAdvanceUnavailable: false`. Without that field, the existing merge retained a previous `true` flag even after new figures were successfully written, leaving the UI's delay warning stuck on. The real manual-import regression begins with a failed stored observation and verifies that both the persisted record and public response recover. The refresh result also preserves a source's retry delay so the workflow honors a 429 backoff.

Production's post-fix import exposed a recovery blocker: a prior failed import left the Hindi catalogue in a long `import_cooldown`. The runner stopped whenever a retry delay exceeded 60 seconds, so it never reached the existing authenticated second-attempt recovery. Import-mode lease/cooldown responses now reach that already-authorized attempt after the normal short workflow backoff, still capped at three attempts. Upstream rate-limit waits, active import leases, and validation-mode behavior retain their existing limits. The captured production response (1,298,440 ms remaining) and these boundaries have regression coverage.

During verification the source revised its UK methodology and updated the other markets. The newer captured headline is **39,489 / $738,221**, displayed as **$738k**: North America 29,911 / $570,166, UK 5,678 / $101,588 and Australia 3,900 / $66,467. UK now publishes an adjusted booking midpoint separately from 11,838 raw off-sale seats. Filmee reads the published primary `tickets`, currency totals and matching adjusted date rows; it neither substitutes the raw count nor calculates its own estimate. Country notes label the source's estimate.

The same source revision added a concatenated explanatory `UK.foot` string. The parser now projects only consumed data fields (including nested chain coverage and prices for the formats present in the feed) instead of requiring every annotation to be literal. Ignored metadata is never evaluated. Consumed values remain literal-only, the published worldwide expression retains its restricted interpreter, and computed keys, object spreads and duplicate consumed keys remain invalid. The updated capture, ignored text/nested annotations, adjusted UK headline, downward revisions and executable financial-field rejection have regression coverage.

### Expanding worldwide coverage and independent manual refreshes

Boxoffy added Germany to its published worldwide roll-up on 18 October. The earlier fixed UK/Australia/North America expression and region whitelist rejected that update, retaining $738k. The source's new reconciled total is 40,666 / $763,248, including Germany 1,177 / $25,027.

The adapter now discovers newly referenced market constants from the published roll-up's financial expressions and rows. It projects only literal tickets and USD values, validates country identity references, rejects overlapping/duplicate markets, executable financial expressions and currency mismatches, and reconciles every row against the source headline. Unused presentation metadata is never executed. Region validation, worldwide breakdowns and filters accept the verified additional markets; missing optional coverage figures are omitted. There is no hardcoded replacement financial total or fabricated scan timestamp.

The existing explicit, shared/cooldown-protected refresh job now merges a standalone overseas observation atomically without acquiring or clearing the unrelated India catalogue import lease/backoff. Other films, scheduled clocks and import ownership remain untouched. Normal scheduled imports use the same provider and expanded validation, and preserve newer manual figures and success state if an older observation finishes later. Preview manual refreshes still validate in-memory and never publish financial observations to production. Classified manual failure logging contains no credentials or source bodies.

### Independent country scopes and recovery

On 19 October Boxoffy changed the UK headline to 5,472 seats unavailable across Cineworld and modelled Showcase, while its measured date table contains only Cineworld's 4,985. Requiring those differently scoped totals to match rejected every refresh. The adapter now reads the explicit `cwGone`/`scGone` literal components, checks that they sum to the published UK headline, and accepts the date table only if it reconciles to the national headline or the explicitly identified Cineworld component. It never distributes the missing Showcase figure across dates. Financial fields, coverage and worldwide reconciliation retain their existing strict validation. Source-marked blocked seats are labelled as unavailable seats, with the Cineworld-only date scope and estimated-value caveat visible. Additional market discovery still follows the validated worldwide expression.

The captured consumed declarations and feed dimensions are regression fixtures, not replacement production totals. The bundled fallback is unchanged. The real live producer also validated the new report through the normal source and TMDB requests.

Standalone overseas freshness now follows its own successful `fetchedAt` and failure flag. An India catalogue check cannot refresh that clock or make an unrelated catalogue failure mark fresh overseas data stale. When a late cached response loses to a newer observation, the client also keeps the selected observation's successful state; the response can no longer turn a just-refreshed report back into a failure.

Overdue stored reports trigger a retained, nonblocking production recovery through the existing public refresh job. In-flight work is coalesced, the database lease/cooldown remains shared across instances and manual taps, and source-requested backoff is preserved in job metadata and public classified failure fields. Preview reads never start production recovery. Visible clients recheck delayed reports after 30 seconds, and the existing hourly freshness audit now checks overseas observations too. Invalid financial data still retains the last verified report rather than guessing a replacement.

### UK multi-chain coverage, captured 25 October

The live source expanded UK coverage beyond Cineworld and Showcase to include
Vue and other cinemas. The saved report stayed at $2,790,712 because its two-chain
reconciliation rejected the new four-component headline on every refresh.

The adapter now consumes the source's literal `vueGone` and `othGone` fields when
present. All four components must be nonnegative integers and sum exactly to the
national headline; partially supplied components and executable/ambiguous values
still fail. Older two-chain captures retain their original contract. UK coverage
and notes describe the expanded scope without calling measured Showcase figures
modelled. The dates remain Cineworld-only; no other-chain bookings are allocated
to dates.

The captured source reconciles 283,538 seats/tickets and $3,057,583 estimated
worldwide value. UK is 10,844 / £146,394 ($194,016 source USD equivalent), including
7,704 Cineworld, 1,087 Showcase, 1,687 Vue and 366 other-chain observations.
The source US scan is 24 October at 18:59:56 UTC; Filmee's check time stays separate.
These are test expectations from actual responses, not replacement production
figures. The live producer validated the same report through its normal requests.

A new adapter revision permits one retry of the repaired parser failure during
its existing cooldown. Active leases and source-access/rate-limit backoff remain
unchanged. Manual publication tests cover successful persistence, clearing stale
state, preserving unrelated catalogues, the shared button cooldown, and preview
validation without changing stored financial observations.
