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
