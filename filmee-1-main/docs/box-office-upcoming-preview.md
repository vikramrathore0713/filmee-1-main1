# Upcoming-film tracking

Upcoming films with a Sacnilk advance-booking tracker now use the same Box Office
catalogue, film routes, cards and booking breakdown as released films. Their cards
and summary show India advance gross and tickets instead of unavailable collection
totals. Released-film presentation, daily net collections, language filters and
navigation are unchanged.

Active upcoming advance-booking trackers appear before released films, ordered by
the nearest release date. This keeps them visible on the initial 30-film page
without requiring a search or repeated Show more taps. Released films retain their
existing newest-first order; saved browser catalogues use the same ordering.

The hourly importer discovers upcoming links from the advance-booking index and
also refreshes previously tracked URLs. Jailer 2's supplied URL is registered so
it can be tracked before it appears in the index. Its actual source release date
is used; the legacy `2025` URL suffix is not a release-date assertion. Source
metadata limits it to Tamil, Telugu and Hindi. TMDB corroborated the title and
15 October 2026 release date for movie 1234139 and its existing poster.

The small initial snapshot records the source's 11 October, 5 PM IST observation:
6.60 cr on 15 October, 2.10 cr on 16 October. Ticket counts in this snapshot are
converted from the source's rounded lakh values. Later imports replace those
observations with current source values. Source time is separate from import time.
No booking gross is treated as India net or worldwide box office collections.
All-language rows take precedence over language splits when calculating totals;
countdown history and a table's total row are never counted as show-date sales.

Source requests run alongside the existing catalogue fetch, with a 25-second
deadline and at most 12 tracker URLs per language. The existing authenticated
hourly schedule remains unchanged. There are no new Firebase rules, environment
variables, authentication paths or browser-side scraping requests. Public reads
can expose the seed without writing new upcoming documents. Failed advance reads
retain the last verified observations and expose a delayed-refresh state.

When the collection catalogue adds a tracked film, its existing upcoming route
and booking record keys are retained while adding the released-film records.

Verification uses the existing box office test suites plus a representative
server-rendered fixture based on the supplied page's visible show-date report.
This workspace restricts raw Sacnilk HTTP access; the search tool verified the
published metadata/report, but a direct live import from the new source and
physical iPhone Safari/PWA behavior still require verification.
