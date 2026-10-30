# Verified advance coverage, 30 October 2026

Base: main `eff7e939eae0bbf214d09a2ad000a06eed6f24c2`; reviewed merged
preview #164 before creating `preview/advance-verified-cities`.

## Cause and correction

The live tracker publishes cities but no cinema count. The existing backend
already validates and stores `advanceHeadline.summary.cities`. The report hero
nevertheless always rendered a Cinemas metric, deliberately showing a dash for
the missing count. This was a presentation defect, not a failed data refresh.

Use a verified cinema count when published; otherwise show the city count from
the same summary observation. Never borrow coverage from an older detailed
report to fill a missing current metric. Hide unreported coverage, tickets and
shows instead of displaying empty summary tiles. Label whole-film coverage
`Cities (all)` or `Cinemas (all)` when a language is selected. Confirmed zero
counts remain distinct from missing values; invalid coverage counts are omitted.
Two remaining tiles share the row, and an empty metrics row is not rendered.
The existing visual styling, navigation, data contracts and source timestamps
are preserved. No backend writes, figures, sources, schedules or services change.

The information section also omits missing coverage counts. Available historical
report breakdowns retain their own timestamp and are not presented as live.

## Live evidence

Ordinary HTTPS GET of the registered Sacnilk tracker returned HTTP 200 at
2026-10-30T11:18:53Z. The unchanged parser read the 4 PM IST observation:
17.6107979 crore including blocked seats, 14.7184474 excluding them, 350,423
tickets, 7,066 shows, **216 cities**, and no cinema count. This agrees with the
user's screenshots. These values are evidence, not production constants.

Existing captured tracker/report fixtures exercise the complete parser-to-UI
path offline. The 29 October fixture has its own verified 195-city observation;
tests must not replace that historical count with today's value.

## Verification

Local TypeScript, production/PWA build, 528 backend tests and 88 frontend/cache
tests pass. Browser verification and deployment results are recorded in the PR.
An older browser setup assumed the default All releases catalogue included
advance-only Jailer 2; tests now enter Advance and select languages inside the
report, matching the existing product. Per-language figures, catalogue Back,
filters, failure retention and release-transition coverage remain in place.

The executor permits Sacnilk source reads but not direct FILMEE/Vercel HTTP
requests. Live deployed UI readback must be distinguished from local browser
tests and deployment status. No Firestore repair or new source refresh is needed:
the already saved city field becomes visible when this frontend is deployed.
