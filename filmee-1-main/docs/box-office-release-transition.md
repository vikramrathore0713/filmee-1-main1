# Released-film collection identity

The October 16 live Tamil catalogue contained Jailer 2 twice:
`9463` was the regular collection identity with worldwide and India-net totals,
while the older `advance-Jailer_2_2025` tracker had the same verified October 15,
2026 release and TMDB identity but no collection records. A prior import had
already cleared its advance-only flag. Retaining catalogue entries by source ID
alone kept both alive, and past-release presentation made the tracker look like
an unavailable collection. Its obsolete URL year also prevented the existing
strict URL-based cross-language promotion.

`utils/boxOfficeRelease.js` now consolidates released entries against one verified
collection identity on reads, imports and browser-cache presentation. Exact title,
release date and year must agree, and conflicting source/TMDB identities or
ambiguous candidates remain separate. Old IDs become aliases on the canonical
film. Old public links resolve to canonical collection and detail storage, including
through another language catalogue. Read-only reconciliation does not scrape or
write financial observations.

The release cutoff is midnight in Asia/Kolkata, including release day itself.
Upcoming films retain their advance interface. After release, the collection hero
and Daily collections section take over; Day-wise bookings sit inside that section.
Booking gross is kept distinct from India net and worldwide gross. Missing daily
collections are not invented from booking amounts. Daily-language selection also
recovers when a compact cached summary precedes the full collection table.

Hourly imports retain daily/cumulative collection record identities and select
corrections by observation time rather than maximum amount. Only booking records
receive booking IDs. Absorbed legacy reports cannot overwrite a canonical tracker,
and movie-detail matches point at canonical entries. Alias-aware seed/discovery
handling prevents the retired advance entry from being added to the refresh pool
again. Refresh schedules, account access and unrelated BMS tracking are unchanged.

Regression coverage includes stale advance flags, old year slugs, source identity
conflicts, release-day India midnight, downward corrections, later imports,
cross-language reads, old public links, persisted browser caches, delayed daily
tables, booking freshness and mobile layouts.
