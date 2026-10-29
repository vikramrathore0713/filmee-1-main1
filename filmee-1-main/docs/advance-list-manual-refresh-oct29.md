# Advance-list manual refresh routing — 29 October 2026

Base main: 1915ba1d40c3d929d25e93e41f5cf7005362399f.
Reviewed merged preview/ramayana-refresh-reliability (PR #162).
No unrelated open preview changes are discarded.

## Confirmed code failure

The Advance list calls manualCollections with language Advance and no movie ID.
Its general fetchBookingRecoveryCatalog deliberately excludes Ramayana India.
The dedicated refreshRamayanaAdvance branch only runs when a movie ID is present.
Consequently a successful Advance-list refresh can update other films while
leaving Ramayana untouched and still report refreshed.

The actual current manual-refresh module was reproduced in an isolated JS harness
with injected database and provider dependencies: the original module called the
general collector once, called the India collector zero times, retained the old
India observation and returned refreshed. This is a code-path reproduction,
not proof of the user's exact live button response.

## Proposed repair

Include fetchRamayanaAdvance in the Advance-list Hindi producer, alongside the
general registered-film collector. Run its bounded source requests concurrently.
Publish through the already-owned catalogue transaction; do not attempt a nested
Hindi import or bypass any lease. If a source fails, preserve its last verified
figures and flags while allowing another source's independently validated result
to commit. Existing aggregate flags report partial outcomes. Existing detail
refreshes, cooldowns, preview write isolation, schedules, UI and source adapters
remain unchanged. No financial values are hardcoded.

## Verification status

Five focused JS harness scenarios executed the patched module: healthy refresh,
general-source failure with healthy India, India failure with healthy general
source, both failures, and preview financial isolation. They also checked one
India attempt and duplicate-request cooldown. These checks use injected
dependencies; they do not execute the real parsers, Firestore or frontend.

Added production-parser/manual-import regression cases for both preview and
production modes using the existing captured 27 October source fixture.
These Vitest cases have NOT been run in this session.

The managed execution environment failed to provision (container_creation /
container_service_failed / gateway_unavailable). Local commands, full Vitest,
build, browser tests and live production/source readback are unavailable.
Recent Actions jobs have no runner or steps; the previous merged audit already
documented billing-blocked Actions. Do not count those jobs as completed tests.

Overseas uses the existing general collector on the list and its isolated producer
on detail refresh. Its current saved value, current source parity and the user's
movie-detail refresh failure remain UNVERIFIED. The routing repair is not a claim
that either live report is current.

This remains a draft preview: do not merge or report a successful live fix until
the workspace is restored, full regressions pass, and India/overseas manual
refresh responses and subsequent independent prepared reads are checked.
