# Ramayana overseas advance bookings

Ramayana: Rise of a Legend (Filmee/TMDB movie 656908, 5 November 2026) appears in the existing **Advance** filter. The normal Filmee movie title, poster and detail-page link are used. Boxoffy's shorter source title is not substituted for Filmee's title.

## Source and figures

The importer reads the public `https://www.boxoffy.com/ramayana-map.json` feed and the published literal country/price constants on `https://www.boxoffy.com/ramayana`. Acorn parses only literal values; source JavaScript is never executed. Movie identity, release date, source clock, dimensions and totals are validated before publication. Filmee's existing TMDB integration verifies the metadata; there is no new paid API.

The captured 17 October US scan plus the source's additional US dates and Canada produces 27,464 North American tickets and US$521,286 **estimated ticket value**. The initial verified capture is checked in as a first-load fallback. These are overseas presales, not India net/gross or verified worldwide revenue. No foreign amounts are converted into or added to INR records.

The default view shows North America, its ticket count, opening-run date coverage, and a compact US/Canada split. The country picker exposes US, Canada, Australia and the United Kingdom separately. Australia remains in Australian dollars. Canadian and Australian counts carry the source's counted-minimum/partial-coverage qualifications. The US date, language, format and top-five-market breakdowns are collapsed and explicitly scoped; overlapping breakdowns are never summed. Maps, cinema inventories, projections and commentary are omitted.

The UK source reports 2,057 counted tickets and £27,770 estimated ticket value, across 225 shows at 9 of 101 listed cinemas (1,438 listed shows). The counted dates are 5–7 November, with 819, 617 and 621 tickets respectively. These ticket counts are distinct from the wider, mostly uncounted footprint. The UK view uses pounds and clearly labels partial coverage and the assumed £13.50 ticket price. Middle East is omitted until the source publishes data.

The US seat-map timestamp is distinct from Filmee's successful check time. Canada and Australia do not supply a precise scan clock; the UI explains this rather than attributing the US clock to every market.

## Refresh and persistence

The provider runs once in the existing Hindi hourly import's first batch, under the same catalogue lease and storage. It does not run for each language, later batch or page visitor. Public catalogue/detail reads remain prepared-data reads.

The existing top-right **Refresh box office collections** button also refreshes this source on its detail page and in Advance. It is available to guests, shares the existing two-minute cooldown, and preserves saved figures if the source is blocked or fails validation. Preview refreshes use the existing validation store and do not write production financial records.

Newer source revisions win over older HTTP fallbacks; valid newer corrections may decrease counts. Client caching retains the complete small overseas report. On release, an existing matching Filmee collection entry absorbs the overseas report and old route as an alias. Its INR collections remain the headline and overseas bookings sit inside Daily collections.

## Verification

Captured-source tests cover headline reconciliation, mixed-currency separation, coverage, invalid/malicious inputs, live-fetch failure, source revision ordering, catalogue eligibility, old-link continuity, and the actual manual-refresh importer. Browser tests cover guest access, phone/desktop layouts, country selection, breakdowns, manual refresh, saved data after failure, and release-day INR precedence. The live source was fetched and reconciled independently of the fixtures.
