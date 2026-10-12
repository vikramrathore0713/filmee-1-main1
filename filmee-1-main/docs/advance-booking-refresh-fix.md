# Detailed advance-booking refresh

The released-film collection importer continued working. The newer full advance
report parser rejected the real Jailer 2 article and the importer retained its
last verified tables, even when an hourly catalogue import succeeded.

## Reproduced source failures

- Text extraction removed closing script tags before loading the HTML again.
  Real scripts then swallowed later markup as text, hiding the release-date
  labels. Simplified fixtures had no scripts and did not reproduce this.
- Actual report headings sit inside a band wrapper. Summary tiles and language
  prose are siblings of that wrapper, rather than siblings of the heading.
- The Day 2 report includes a plain-rupee excluded value (`₹650`), not a
  crore/lakh/thousand value. Its fully sold count is explicitly zero.
- The current source distinguishes housefull shows from fully sold shows.
  Housefull table counts are retained separately and never labelled sold-out.

Live and detailed advance parsers now share text extraction, currency and count
helpers and the existing fetch/retry path. Source identity and date checks remain
required. Complete stored reports survive source failures and partial sections.
Compact catalogue summaries cannot displace full incoming tables. Catalogue
summaries follow the full report selected by the transaction.

Captured fixtures retain source sections, nested tags, article metadata and a
source script. Navigation, ads, images and unrelated articles are omitted. The
capture on 12 October 2026 around 01:20 UTC contained 16.38 cr overall, 15.86 cr
Tamil, and three separate show-date reports. Observation times differ by report;
import time does not replace them. These are regression fixtures, not a new
hardcoded production snapshot.

## Preview refresh

The existing workflow refreshes this preview after relevant branch pushes or a
manual dispatch, once Vercel reports the matching commit deployed. Its OIDC
allowlist names the exact preview branch and workflow; push imports are accepted
only for that branch. It calls the detail-design preview endpoint, not the old
spark preview. Main's hourly schedule and production endpoint remain as configured.
The preview remains unmerged.
After importing, the workflow reads the saved reports through the preview's public
API and checks full tables and delayed flags, logging totals and source timestamps.

Ingestion responses expose refreshed/delayed report counts, and the workflow fails
when detailed refreshes are delayed instead of reporting catalogue-only success.
Server logs identify the report and rejection reason without logging page contents
or credentials. A preview import does not claim that the scheduled job ran.

GitHub schedules can arrive late. The hourly cron is a requested cadence, not a
continuous live stream. Released headline totals refresh every catalogue import;
released-film detail reads continue their existing three-film rotation per language.
