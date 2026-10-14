# Prepared booking reports

The initial Jailer detail screen used the cached catalogue summary, which omits
the full date tables. Its `advanceReport.dates` condition hid the booking controls
until a full detail response arrived. The public endpoint then refreshed trackers
and linked day pages while the viewer waited. Production measurements were
12.41 seconds for the catalogue and 15.22 seconds for detail; the client deadline
was 12 seconds. A retry succeeded because the first request had warmed the cache.

Public GET responses read prepared reports. Catalogue, full report and detail documents are read in
parallel without write/upgrade transactions. A bounded server cache reduces
duplicate reads; storage delays return the last verified prepared payload with
its original timestamps and a delayed flag. The read deadline is 2.5 seconds.
Source fetching stays off the response path. When prepared bookings are overdue,
the hosting runtime retains a backend recovery task after the response. The
same authoritative import lease prevents duplicate work across server instances.
Storage is rechecked before acquiring that lease, so stale CDN responses cannot
reimport already fresh figures. Published partial details can retry after five
minutes; missing/unpublished reports do not force these early retries. Existing
failure cooldowns remain enforced. The scheduled importer remains active.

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
be delayed. Overdue public reads now provide an automatic recovery trigger while
the visitor keeps seeing prepared data. This does not guarantee fresh data with
zero traffic during a delayed timer run, upgrade a hosting plan or create a paid
service. No fetch receipt time replaces a source observation timestamp. Overdue
responses are not CDN-cached, and normal stale revalidation is bounded to one
minute. Foreground pages recheck delayed reports after thirty seconds.

Linked day articles get a separate fifteen-second fetch budget. They previously
inherited the overview/discovery budget and could fail immediately after that
shared deadline expired. The source's identity and completeness checks remain.
Discovery now has a separate five-second limit before the registered tracker
budget begins. Complete page reads, including retries and bodies, are limited
to eight concurrent tasks per import. Upcoming registered films are prioritised;
all registered films remain in the refresh batch. Fresh upcoming booking rows
are not marked stale by an unrelated old collection-detail failure.

All covered languages use the same headline selection: a verified single-language
release can use whole-film ticket and show observations for that language. A
multi-language release uses only published version counts. Nayyi Navelli's live
Hindi tracker therefore supplies 40,452 tickets and 1,937 shows in the captured
6 PM IST observation. Its current tracker does not publish cinemas, which is
explicitly displayed as unavailable without a broken multi-line word. Older
detailed article observations retain their independent timestamps.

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
