# Released-film advance accuracy

On October 13, Filmee's Drishyam 3 detail returned booking rows imported on
October 12 at 13:31:45 UTC while its collection totals had refreshed on October
13 at 18:21 UTC. For the October 13 show date, Filmee reported 4.4010976 crore
and 244,481 tickets; Sacnilk's tracker reported 5.1388105 crore and 287,658
tickets. October 14/15 bookings and newly added October 17/18 dates also differed.

The detail importer discovered the tracker but did not retain its URL. Released
films were excluded from advance discovery and on-demand refresh; their booking
rows depended on the rotating three-film detail batch. A fresh collection import
therefore hid old bookings. Drishyam's overall article also contains a Premiere
row, which the report parser rejected. Its released tracker has daily tabs rather
than a live overall headline, so it must retain its published header timestamp
without inventing an overall observation.

The preview registers legacy trackers from already verified booking records,
persists tracker identity on detail refresh, discovers released trackers, and
refreshes every registered recent tracker each import. Only new discovery rotates.
Public reads use the existing five-minute live-source cache independently of cron.
Validated tracker rows refresh independently of article tables and collection
totals. Older articles and failed tracker reads retain previous booking values and
their real timestamps. Premiere and later ordinal day-report URLs are supported.

The booking section exposes its own source/fetch times, marks bookings older than
one hour delayed, links to the original tracker, and uses the Indian calendar day
when choosing the current show date. Source precision is retained in the API;
display formatting remains the established four-decimal crore/lakh formatting.

Captured factual fixtures cover all 18 show dates observed initially; a later live
read returned 19 dates including October 19. Regression coverage includes legacy
registration, hourly persistence independent of detail rotation, all registered
trackers being refreshed, corrections, article failure, stale replies, Premiere
rows, trusted later report links, browser refresh, and midnight in India.

The existing cron remains `17 * * * *`. GitHub's actual scheduled runs on October
13 started at 02:35, 10:41 and 18:21 UTC, so cron alone cannot guarantee an import
every hour. The preview adds an independent read-only parity check after scheduled
imports, comparing Drishyam's public API with raw Sacnilk DATES (gross, tickets,
shows and row freshness). It retries a changing source three times and fails the
workflow on an unresolved discrepancy. This check activates after merging into
main; preview publication does not dispatch an import or modify stored figures.
