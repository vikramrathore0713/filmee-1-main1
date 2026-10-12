# Advance data during a storage outage

Main `489e10a` contains the earlier source-parser repair. The existing catalogue
preview `cb93c3b` changes presentation only and includes that repair in its base.
Both deployments nevertheless returned the bundled morning Jailer 2 report:
9.53 cr overall, 9.25 cr Tamil, `storage: verified-snapshot`, `stale: true`.
Cache-busted reads reproduced this on the production and detail-preview domains.
The main scheduled import at 02:27 UTC succeeded for all six languages, including
the detailed advance reports. A subsequent Firestore REST read returned HTTP 429,
`RESOURCE_EXHAUSTED`, `Quota exceeded.` This is a stored-read failure after the
successful import; repairing the HTML parser did not cover it.

The public API now uses the existing verified live-source importer when stored
reads fail. No new figures are hardcoded and neither tracked source snapshot is
edited. Full overall and show-date reports stay available during the outage.
Source fallback requests share an in-flight fetch per language, cache successful
results for five minutes, and retry delayed results after one minute. A short
stored-read cooldown avoids repeated failed reads from one server instance.
CDN responses cache for five minutes with one minute of revalidation allowance.
These are periodic source observations, not a continuous sales stream.
After stored reads recover, advance reports in a failed import's retry cooldown
can also use a newer verified source observation. This overlays advance data
only; released-film collection rows stay in their stored catalogue.

Source timestamps decide which report is newer. Complete cached reports survive
older, partial or failed source responses, with delayed flags. The browser also
retains its newer advance report if a cold server returns an older HTTP 200
snapshot. Newer source corrections can reduce amounts normally. If storage and
source are both unavailable on a cold server, saved figures remain delayed.
Released-film snapshot rows remain delayed during a storage outage; this repair
does not claim to refresh their collection totals. Firestore quota limits remain
in place and no billing or project configuration is changed.

The workflow accepts this exact preview branch and checks its matching deployment.
Public report verification now runs on main schedules too, including after a
failed import, and rejects bundled/stale advance reports. Logs distinguish
Firestore reads from verified source fallback and emit a storage warning.
The hourly schedule and production destination remain unchanged.

Validation covers the real quota-error read path, catalogue/detail agreement,
request deduplication and expiry, retained complete reports, older observations,
partial/failed sources, stored-read recovery behavior and exact workflow claims.
Browser checks cover retained selections and the sequence old report → refreshed
report → older successful fallback without losing the newer figures.

The live source observed during investigation reported 16.67 cr overall and
16.14 cr Tamil, with `dataAsOf: 2026-10-12T02:30:00Z`. This is verification evidence,
not a production constant. Final deployment/readback results are recorded in PR #79.
