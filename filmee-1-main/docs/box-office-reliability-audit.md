# Box-office refresh reliability audit — 14 October 2026

This preview starts at main `107fd081255f14c556de2e7cca3a51a4bd7636e3`, retaining the merged booking-recovery and PWA authentication fixes. It changes the existing pipeline and keeps GitHub Actions. It does not establish permanent reliability from a single passing run.

## Confirmed failures and limits of the evidence

Eight job logs were compared, covering failed and successful imports and prepared-read verification. The screenshots match [run 38603592147](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/38603592147), commit `a69778a4`: deployment passed; authenticated import and immediate freshness steps were deliberately skipped on that recovery preview; the prepared-report verifier failed. Jailer had stale Tamil/Telugu booking clocks and delayed linked reports. Nayyi also developed a delayed-report flag during retries. This was not an authentication or all-movies database outage.

| Evidence | What failed or succeeded |
| --- | --- |
| [38446043172](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/38446043172), 13 Oct | All six imports returned HTTP success and movie counts. Hindi/Telugu had unavailable detailed articles, and the old workflow failed on that count. Optional unpublished articles and required previously published reports were not distinguished. |
| [38454248746](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/38454248746) | Imports completed, but individual Hindi/English/Malayalam booking refreshes were incomplete. |
| [38456541715](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/38456541715) | Tamil failed three full-language attempts. The delayed movie IDs changed on each attempt; repeating healthy reads introduced new opportunities for partial failure. Public verification and Drishyam parity subsequently passed. |
| [38603592147](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/38603592147), [38604847469](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/38604847469) | Prepared reads exposed stale booking clocks and delayed date-report flags. On the latter run Jailer recovered, while Nayyi remained delayed. |
| [38548470919](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/38548470919), [38592917339](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/38592917339), [38606184588](https://github.com/vikramrathore0713/filmee-1-main1/actions/runs/38606184588) | Production import, six-language freshness, independent Drishyam comparison and prepared-report checks all passed. |

The historical Actions logs expose result counts/flags, not the corresponding server-side HTTP/parser exceptions. The exact transport or parser cause for each old delayed film is therefore **unconfirmed**. Contemporaneous Vercel function logs or a new classified failure are needed to distinguish timeout, access denial, rate limiting and parser changes for those individual observations. There is no evidence here of CAPTCHA blocking, missing secrets, or Firestore failure as the common cause of these incidents.

The already merged recovery fix addressed shared deadlines, excess concurrent reads and recovery queue deduplication. Those improvements remain. Repeating entire language imports, treating optional articles as errors, coupling collection pagination to booking publication, and missing diagnostic detail were separate weaknesses; a successful retry did not remove them.

## Sources and schedules

| Source family | Metrics and observed health |
| --- | --- |
| Sacnilk collection listing, `Box_Office_Collection` | Verified 2026 India net/gross and worldwide totals; complete pagination and identity/year validation. Live Hindi audit parsed 137 films. Its entire listing can fail if pagination changes; this is now independent of booking publication. |
| Sacnilk `/movie/…` | Source-labelled worldwide/India/overseas totals and dated daily net/gross observations. Live detail reads passed in all six languages: Dhurandhar 2, Jana Nayagan, Peddi, KD, Bethlehem Kudumba Unit and Spider-Man. No separate paid opening-day/weekend/lifetime source is configured; daily and to-date source observations supply the existing views. |
| Sacnilk live advance trackers | Show-date gross, tickets, shows and published language observations. Live Jailer and Nayyi reads passed with independent source clocks. A current HTTP read of unchanged source values is valid. |
| Sacnilk overall and linked day articles | Detailed states/cities/formats/date breakdowns. Live Jailer and Nayyi overall/day parsing passed. Articles may be absent before first publication or update later than the live tracker. Previously published articles that fail remain genuine partial failures. |
| TMDB | Metadata/artwork matching only, never collection figures. Metadata failure cannot invalidate validated collection values. |

The existing box-office cron remains **`17 * * * *` UTC**, once per hour at minute 17, without DST conversion. Advance refresh covers registered trackers in the existing pre-release/recent-release window; source observations keep their own publication timestamps. Collection headlines use the same hourly job. Detailed daily collections retain the existing rotation of three movies per language, prioritising new/recent releases. There was no independent daily collection cron to preserve. The BMS schedules are untouched.

GitHub schedules can start late or miss expected hours. The observed 14 October scheduled-run gap from 10:17 to 15:50 UTC exceeded five hours. Workflow telemetry now separates a lower-bound timer delay from runner queue time and source processing time. It cannot infer which missing hourly invocation GitHub intended. Existing traffic-triggered recovery helps active bookings; zero-traffic freshness still depends on GitHub scheduling.

## Implementation and recovery

- `source-request.js`, `sacnilk.js`, `catalog-source.js`: body-inclusive deadlines, two bounded attempts for transient failures, backoff/jitter, Retry-After handling, empty/oversized response rejection, and classified access/rate-limit/timeout/parser failures. No CAPTCHA or anti-bot bypass.
- `upcoming-source.js`, `catalog-store.js`: independent listing/booking results; preserve old collection values when listing fails while publishing validated bookings; retain per-film attempt/outcome diagnostics; preserve booking clocks when combining stored/listed movies; reuse recently validated pages on workflow retries. Required failures remain partial.
- `detail-refresh.js`, `refresh-result.js`: separate current-attempt collection-detail failures from other successful sources; report source/movie/stage/status/HTTP status and elapsed time where measured. Existing fetch/publication clocks are not replaced by failed-attempt times.
- `store.js`: reject invalid/non-finite/negative amounts and duplicate record IDs before merging. Real reported zero and newer downward corrections remain valid. Existing deterministic IDs, correction history, transactional leases, two-minute lease expiry, cooldowns and last-known-good retention remain.
- `refresh-box-office.mjs`, `check-booking-freshness.mjs`, workflow: two concurrent language workers, at most three classified attempts, short-lived identity renewal per attempt, strict response contracts, per-language job summary, malformed/empty public response rejection, and nonzero exit for persistent required failure. A failed language does not stop the others.
- `api/box-office.js`, `github-auth.js`: authenticated `mode=validate` reads and validates sources without writes or public-read recovery. The exact new preview identity is forbidden from importing, regardless of query parameters. Manual dispatch defaults to validation; scheduled/main-push runs import after the matching deployment succeeds.

Successfully validating the same numbers is healthy even if the source has not published its next update. It creates no duplicate history and never invents a new source publication time. Failed or incomplete source responses retain the last valid records and their clocks; monitoring identifies the partial result. Failure notifications remain enabled.

## Verification and remaining risks

Offline checks cover normal ingestion, source markup/schema changes, empty data, body timeouts, transient HTTP failures, Retry-After, partial sources, unchanged publication clocks, invalid values, duplicates, concurrent leases, interrupted-worker recovery, retry reuse, preview write denial and workflow result validation. Existing opening/report UI checks, TypeScript and production/PWA budgets are included in validation. Final counts and deployed workflow evidence are reported with the preview handoff.

Read-only source audits passed: Hindi listing, six language collection-detail pages, and Jailer/Nayyi live/overall/linked reports. Observed live totals at the audit's 17:30 UTC source clock were Jailer ₹71.1780108 cr / 3,717,728 tickets / 40,612 shows and Nayyi ₹1.8134569 cr / 70,227 tickets / 4,703 shows. These are point-in-time observations, not fixed expected future values.

Remaining risks are upstream markup/access/publication changes, source latency, serverless/storage limits, skipped GitHub schedules, and not-yet-observed intermittent failures. This workspace cannot call the Vercel public API through its network policy; deployed validation is performed by the preview's GitHub workflow. It does not write production. Production ingestion of this implementation awaits approval and merge, followed by the main import and public checks. Multi-run scheduled production evidence is still required before judging long-term reliability.
