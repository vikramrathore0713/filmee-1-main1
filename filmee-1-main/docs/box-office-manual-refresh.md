# Manual box-office collection refresh

The collection list and each film detail have a public refresh icon alongside the
scheduled imports. It works for guests and members. The list refreshes collection
headlines for the selected language; All releases checks the six language listings.
A film refresh fetches that verified film's daily and cumulative collection page.
An upcoming tracker uses its existing targeted booking/report extractor.

The explicit `POST /api/box-office?language=All&refresh=1` path is separate from
authenticated scheduled imports. `movie` may identify an existing prepared film;
caller-selected source URLs, records, producer modes and batches are rejected.
Status `GET` requests read saved state without scraping. A shared Firestore
transaction grants one public job at a time with a two-minute cooldown and an
expiring lease. Individual-language import leases and failure backoffs still apply;
manual work never impersonates a scheduler or overrides a running import. Source
requests share a 42-second deadline within the existing 60-second function limit.
The job records metadata, not financial response payloads. Scheduled timestamps and
workflow timing stay unchanged.

New source readings use existing parsers, release reconciliation and import merging.
The list retains absent films, details retain verified missing fields, source
failures keep saved figures, and partial language failures are reported explicitly.
Public responses exclude internal job tokens, history and diagnostics. The browser
retains filters and figures during refresh, joins running work via read-only polls,
and observes cooldowns. A late cached response cannot replace newer corrections
or remove newly reported daily rows. Navigation cancels updates to a different scope.

Preview runs use a read-through in-memory validation store for financial imports;
only a separate preview job-metadata document is written. The initiating preview
response can display fresh validated figures without publishing production data.
Other visitors and later reloads continue to read the saved production observations.
After an approved merge, production refreshes publish via the normal importer.

Validation includes real parser/importer fixture runs for catalogue and daily
collections, preview write isolation, partial failures, concurrent visitors,
shared cooldowns, scheduler leases, expired jobs, request boundaries, client cache
ordering and phone browser flows. No test accounts or production test figures are
created.
