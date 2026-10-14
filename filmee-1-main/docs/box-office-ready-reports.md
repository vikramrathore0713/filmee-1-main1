# Prepared booking reports

The initial Jailer detail screen used the cached catalogue summary, which omits
the full date tables. Its `advanceReport.dates` condition hid the booking controls
until a full detail response arrived. The public endpoint then refreshed trackers
and linked day pages while the viewer waited. Production measurements were
12.41 seconds for the catalogue and 15.22 seconds for detail; the client deadline
was 12 seconds. A retry succeeded because the first request had warmed the cache.

Public GET requests now only read reports already prepared by the authenticated
backend importer. Catalogue, full report and detail documents are read in
parallel without write/upgrade transactions. A bounded server cache reduces
duplicate reads; storage delays return the last verified prepared payload with
its original timestamps and a delayed flag. The read deadline is 2.5 seconds.
The public route does not fetch external trackers or day-report pages.

Booking controls render from the validated compact report immediately. Complete
tables survive newer catalogue observations; retained breakdowns keep their own
observation time. Two recent complete public detail responses can survive reloads
in bounded browser storage (one MB total, at most 24 hours). Dates, report scopes
and identity checks remain intact. Transient reads retry automatically twice,
then recheck in the background. Saved detail views do not require a Retry click.

The backend import persists full overall and date reports independently of
visitors. Its workflow checks the prepared Jailer documents in Tamil, Hindi and
Telugu after importing, including cities, formats, states and date reports.
Public freshness and the independent released-film comparison remain enabled.
Publication on main also runs the importer after its matching deployment, so a
new release prepares reports automatically. Report-level provenance distinguishes
stored reports from bundled fallbacks in the prepared-report checks.
Imports invalidate the local prepared-read cache. Every authenticated background
import records its publication time.

The existing hourly GitHub schedule remains `17 * * * *`. GitHub scheduling can
be delayed; an exact hourly delivery guarantee requires a dedicated hosting
scheduler. This change does not upgrade a hosting plan or create a paid service.
The hosting plan has been requested to determine whether Vercel hourly cron is
available. Backend freshness is reported honestly rather than invented on reads.

Regression checks cover immediate controls during a held response, automatic
recovery after a failed read, complete controls across reloads, newer catalogue
observations, source-independent stored reads, bounded storage delays, accurate
timestamps and preservation of missing-film results. Provider branding and
comparison links remain absent.

On 14 October, the final live audit found different source revisions for
Drishyam 3: the saved October 15 row used the 2 PM IST revision, while the
independent read showed the 3 PM correction (3.0093684 crore instead of
3.015733). The logs do not retain both intermediate tracker responses. The
importer also allowed a later detail fetch of an older source revision to
replace newer catalogue rows; the regression test reproduced that overwrite.

Booking observations now compare `advanceUpdatedAt` first for the same tracker.
Equal or unavailable source clocks use the existing fetch-time comparison.
This protects both detail-to-catalogue publication and later catalogue imports;
the source observation helper follows the same rule. When selected booking rows
come from the detailed report, their revision and fetch timestamps come from
that report rather than a different cached tracker response. Retained rows keep their
original fetch and update times. Newer downward corrections remain valid.
The independent live comparison still requires every show date's exact gross,
tickets and shows; no tolerance or failure check was weakened.
