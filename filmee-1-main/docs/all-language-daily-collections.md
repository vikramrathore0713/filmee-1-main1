# All-language daily collections

Preview branch: `preview/all-language-daily-collections`, based on latest main
`73e9227ea5c8f9e24dfec3b175ccc5c64d35b314`. Publication account:
`vikramrathore0713`. Main remains unchanged until preview approval.

## Observed gap

The production Spider-Man: Brand New Day detail (`sacnilk-13805`) had daily rows
for six individual languages, including 49 English days, but no all-language
daily series. Sacnilk's public movie page separately publishes a film-wide
`daywiseNetChart` with 89 day labels, net values and gross values. The previous
parser only read linked `a.dw-day` language cards; later cards are plain `div`s.

The public chart contains 89 all-language days (30 July through 26 October),
including day-one India net of ₹60.60 crore. Its net series sums to ₹500.78 crore.
The complete English card series contains 82 reported days. Some other language
series cover fewer days. Missing language rows are never treated as zero.
The chart's explicitly published zeroes are retained with unknown final status.

## Import and display

Read literal chart arrays under the labelled public film-wide chart only.
The source's JavaScript is parsed, never executed. Require bounded, strictly
ordered unique day labels, aligned array lengths, nonnegative finite monetary
values and agreement with dated source cards. Derive calendar dates from the
verified film release and explicit day number. Strip binary floating-point noise
without turning a missing value into a collection figure. Preserve local INR
net/gross units; no tax calculation or currency conversion is used.

Prefer a directly published all-language card over its rounded chart point, with
conflicting values rejected. Never sum overlapping aggregate and version rows.
Where no public all-language chart/card exists, retain the available language
history and show that the combined daily report is unavailable. No subscriber
endpoint is used.

Read dated cards with and without article links. Linked cards keep their article
URL; unlinked cards retain the movie source URL. Source-labelled day-zero paid
previews retain their real date and are not manufactured in the combined series
when the source does not include an aggregate preview observation.

The common released-film daily view defaults to All languages when available.
It keeps individual-language filters, expands the complete reported history,
shows source-provided daily gross alongside net, and totals only the selected
series. The reported-days total is separate from the cumulative lifetime cards;
those independent source observations can differ. Percentage changes across a
missing date explicitly compare with the previous reported day.

Full daily histories remain in `box_office_movies`, not copied into every
single-document language catalogue. Summaries retain cumulative collections
and advance-booking records. Detail reads and the existing producer preserve
full daily rows. The client accepts longer histories within its existing byte
and retention limits.

## Existing films and rollout

This is the shared importer/view, with no Spider-Man-specific production totals
or selectors. Live read-only source validation also passed for Dhurandhar 2:
The Revenge (106 all-language days and a separately labelled paid preview),
Jana Nayagan (86), and Bethlehem Kudumba Unit (63). Captured consumed public
sections are regression fixtures, not replacement production records.

Existing stored reports gain the series on the next detailed source refresh.
Opening a saved report alone does not fabricate or silently backfill new money.
Use the film detail's existing refresh button for an immediate update; the
scheduled rotating detail importer uses the same parser. The feature applies to
released films in Filmee's current catalogue where public source data exists.
The catalogue's existing year/discovery scope is unchanged.

Preview refreshes exercise the real producer in its isolated validation store;
production observations stay unchanged until an approved main deployment and
subsequent source refresh. No bulk production migration, rules change or paid
source access is needed. Current GitHub scheduled jobs still require the account
billing restriction to be resolved.

## Verification

Regression coverage includes the actual Spider-Man and Dhurandhar captures,
explicit zeroes, omitted days, unlinked cards, paid previews, duplicate prevention,
unsafe source expressions, malformed/unaligned chart data, year boundaries,
manual publication and preview isolation, long-history cache retention, and
catalogue document size preservation. Browser checks cover All languages by
default, language selection, all-day expansion, refresh of an existing report,
light/dark layouts at 320/390/1440 pixels, and existing released-film displays.
Exact counts and live deployed preview verification are in the pull request.
