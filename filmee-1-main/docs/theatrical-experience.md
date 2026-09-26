# Theatrical Experience data contract

The Experience UI never derives presentation claims from TMDB. TMDB supplies catalogue identity, poster and release metadata only. Technical claims must arrive through a source adapter and retain field-level provenance.

## Firestore collections

- `movie_presentations`: one deterministic `movie_{tmdbId}` document per movie.
- `theaters`: physical venue identity, address and aliases.
- `auditoriums`: screen-level hardware and presentation capabilities; never store these only on the theater.
- `screenings`: expiring movie + auditorium + advertised-format records.
- `format_definitions`: normalized format vocabulary and display metadata.
- `sources`: adapter state, source priority and content hash.
- `source_records`: field-level evidence and source URL.
- `scrape_runs`: backend-only success, unchanged and failure history.
- `experience_recommendations`: optional cached recommendation output.
- `community_corrections`: backend-only moderation queue reserved for a later phase.

Client writes to all authoritative collections are denied. Backend ingestion uses the Admin SDK.

## Adapter boundary

Each adapter lives under `functions/cinemaSources/adapters/` and exposes `fetchSnapshot()`. It must use ordinary HTTP and structured page data before considering browser rendering. The return value contains a normalized content fragment for change detection, a source URL, and normalized entity records with factual fields.

`runCinemaSourceAdapter` handles hashing, unchanged-page short-circuiting, provenance, writes, and failure records. Source-specific parsing must not leak into the runner.

Adapters must inspect applicable robots and site terms before production activation. Authentication walls, CAPTCHAs, anti-bot controls and private endpoints are hard stops.

## Source priority

1. Official format owner
2. Official operator or theater
3. Studio or distributor
4. Hardware manufacturer
5. Reputable trade source
6. Specialist database
7. Specialist curator such as Shrey Tyagi
8. Evidence-backed community correction

Conflicting facts remain separate `source_records`; ingestion must not silently discard provenance.

## Deployment order

1. Deploy `firestore.rules`.
2. Add and test one source adapter at a time.
3. Run adapters manually against a staging Firebase project.
4. Review movie/theater matching and provenance.
5. Enable scheduled refresh only after records are stable.

Until verified records exist, the UI intentionally displays “Presentation details unavailable.”
