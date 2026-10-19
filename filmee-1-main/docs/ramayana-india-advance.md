Ramayana's INR advance page is `/box-office/movie-9986?language=Advance`.
It uses Sacnilk's actual movie identity (9986), release date 5 November 2026,
and canonical FILMEE/TMDB identity 656908. The coming-soon seed has no financial
records and no successful-fetch timestamp. The existing Boxoffy route stays
`/box-office/overseas-ramayana-656908?language=Advance`; its observations and
refresh clocks stay separate, with an explicit Overseas accent and report links.

The two user-supplied Sacnilk pages were inspected on 19 October. The big-release
hero explicitly says Coming soon / Advance bookings open soon. The movie page
has no collection data. The big-release page also contains a Day 1 prediction;
that is news, not advance sales, and is never imported.

The existing box-office workflow gains a separate Ramayana-only timer:
`30 1-23/3 * * *` UTC, or 07:00, 10:00, 13:00, 16:00, 19:00, 22:00, 01:00,
04:00 IST. The server prevents source requests before **20 October 2026,
07:00 IST**, and deduplicates completed scheduled slots. GitHub can start cron
runs late. Workflow dispatch can select Ramayana without touching other films.
This schedule runs on main after the approved preview is merged.
Its workflow queue is separate from the six-language job. Existing active
catalogue leases are respected and briefly retried, while an unrelated import's
failure cooldown cannot suppress this single-film check. Ramayana updates keep
the catalogue's existing failure, backoff and scheduler/fetch clocks intact.

Discovery checks the supplied big-release and movie pages plus the existing
advance listing. Only Sacnilk Ramayana tracker links with verified title and
release identity enter the existing tracker / overall report / day report
producer. All source work has a bounded deadline. The existing Hindi catalogue
lease and advance-report documents persist observations; no new financial
collection, schema migration, auth configuration or rules change is required.
Preview validation uses the existing in-memory read-through store. Public reads
never start Ramayana source work; explicit manual refresh remains supported.

Ramayana is excluded from hourly discovery and traffic-triggered India recovery
so they cannot override the requested cadence. Only this film gets a three-hour
freshness window. Other films and Boxoffy retain their existing intervals.
Unpublished figures are Coming soon, not zero. Failed checks retain saved data
and the actual successful observation clock. Delayed cached coming-soon replies
cannot erase already loaded sales.

India values reuse the existing INR reports and controls. Worldwide INR stays
Coming soon until Sacnilk publishes an explicitly labelled advance table in INR
with its own current timestamp. The narrow worldwide reader accepts a direct
section headed `Worldwide advance booking`, a `Territory`/`Market` and `Advance
gross (INR)` table, and an explicit `Worldwide` total. It does not scrape article
predictions, collection totals or convert Boxoffy estimates. Unknown future
worldwide layouts remain unpublished until verified; optional worldwide parsing
failure does not discard a valid India report.

Regression coverage includes first-run IST gating and slots across midnight,
unpublished vs failed sources, verified discovery, persistence in existing report
documents, preview isolation, currency separation, old-response races, preserved
overseas/released-film behavior, workflow authorization, and compact guest layouts
in light/dark themes at 320px, mobile and desktop widths.
