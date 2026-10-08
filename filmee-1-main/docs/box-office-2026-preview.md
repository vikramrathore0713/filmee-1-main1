# Six-language Box Office preview

Continues `preview/box-office-spark` / PR 50. Main remains unchanged.

## Real source import

Source: https://www.sacnilk.com/entertainmenttopbar/Box_Office_Collection?hl=en

The source's ordinary POST `action=filter_movies`, `date_range=All Time`, language and offset exposes structured pagination metadata and HTML cards. Every page was consumed, count-checked, de-duplicated and filtered on the **explicit displayed release year 2026**, not URL guesses or relative "This Year". This preserves the archive after January 2027.

| Language | 2026 entries | All-time source rows checked | Pages |
| --- | ---: | ---: | ---: |
| Hindi | 135 | 168 | 9 |
| Tamil | 148 | 206 | 11 |
| Telugu | 162 | 219 | 11 |
| Kannada | 156 | 207 | 11 |
| Malayalam | 109 | 146 | 8 |
| English | 107 | 128 | 7 |

Listing checks: 2026-10-08 02:29:33–02:29:57 UTC. Latest successful detail import: 2026-10-08 02:35:35 UTC. The bundled, server-only real-source snapshot contains 817 source entries, 8,911 records and 816 parsed detail pages. Toxic's detail page reports conflicting rows; it has honest listing-only totals. No conflicting daily rows are imported. Gross charts whose date count differs from the source net table are omitted rather than aligned by guessing.

478 entries have verified authorized TMDB identities; 472 have official posters. Others use a placeholder. Matching handles punctuation, edition labels, small letter differences, abbreviations and a missing sequel number when the franchise and subtitle agree. Global and Indian release calendars, year, director and cast corroborate title differences; ambiguous matches are rejected. Cards display Filmee’s canonical title and remain searchable by either title. The exact Sacnilk title stays in the source record. Existing verified TMDB identities retain their IDs when canonical titles are refreshed. The source collection records and fetch timestamps are unchanged. No source poster artwork is copied or substituted. Catalogue language membership is source-reported; headline amounts are film totals, never added across languages or assumed language-only collections.

## Spark and refresh

Six language documents under `box_office_catalog/{language}-2026`; separate detail documents under `box_office_movies/{source-id}`. The trusted initial snapshot migrates lazily and never overwrites a successful import. The previous pilot document remains intact. Admin credentials stay in Vercel server environment variables.

Initial data is 6.2 MB (about 0.58% of Firestore's 1 GiB free storage allowance). Largest language document is 318,283 bytes; largest detail is 120,167 bytes. Per-film catalogue history is limited to five corrections; detail history to 50. Writes are rejected before the 1 MiB limit if a document grows beyond 900 KB, retaining valid stored data.

The hourly GitHub Actions job refreshes all six complete headline lists concurrently. Each language holds a transaction lease and has bounded fetch retries and exponential failure backoff. Three detail pages per language rotate each run, prioritising newly discovered / recent releases. **Day-wise figures are not all checked hourly**; their separate successful check time is shown. New verified TMDB matches also create backend lookup records for the existing movie-page entry.

Expected job footprint: six language leases + six catalogue commits + up to 18 detail commits = about **720 writes/day**, plus rare new-match / first-read migrations and failures. Roughly 3,000–4,000 reads/day for the job, depending on transaction retries. Both share quotas with the rest of Filmee. Public responses are CDN-cached for 15 minutes to reduce visitor reads and database transfer; details retain their actual recorded check times. This needs neither Blaze nor Firebase Cloud Functions. App traffic and existing database usage still determine whether the shared free quotas are exceeded.

GitHub hourly schedules only activate from default `main` after preview approval and merge. Preview workflow configuration exists; do not claim a successful scheduled run until one actually completes. No paid scheduler or permanent scheduler password is introduced: existing repository-scoped GitHub OIDC authentication protects POST.

## UI and checks

`DollarSign` replaces the banknote entry, retaining touch target and accessible Box Office label. Hindi default; newest verified releases first, followed by older releases, then forthcoming / undated films; six-option native dropdown; URL-backed selection survives detail/back navigation. Search and incremental 30-film rendering handle the larger archive. Existing home retention preserves feed scroll. Detail totals, daily table and source-supported advance-booking sections remain native Filmee components. Charts show at most the latest 30 days with an explicit label; the expandable accessible table retains every imported day.

Focused checks cover source units, explicit year and language membership, pagination completeness, duplicate prevention, corrections, missing values, source failures/backoff, OIDC protection and Spark document budgets. Browser checks cover dollar icon, six-language selection/back navigation, totals/table, retries, missing sections, existing movie link, retained home scroll and 320px layout. Typecheck and production build budget must pass before publication.

The matching update backfills metadata into existing Firestore language/detail documents in idempotent transactions. It does not overwrite amounts, histories or source fetch times, and performs no repeated public-browser TMDB searches. Poster images remain on the existing authorized TMDB CDN rather than consuming Spark image storage. One-time poster backfill scripts are resumable and server-only.

The interface is headed “Indian Box Office.” Catalogue explanation and visible provider names/links have been removed; the provider attribution, URLs and provenance remain in internal records. New detail links use generic `movie-` identifiers, while old links remain readable. The source’s Vvan title is mapped specifically to Filmee/TMDB “The Vvaan” (1384514), corroborated by the 25 September 2026 release date, director Deepak Kumar Mishra and five cast matches. This reviewed alias is reused by ingestion and does not relax matching for other films.
