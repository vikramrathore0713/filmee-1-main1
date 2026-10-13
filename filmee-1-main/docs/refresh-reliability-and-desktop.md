# Refresh reliability and desktop layout

The October 13 verification runs on `71b567f` and `a41d0c4` sent GitHub
failure emails because the single import job exited unsuccessfully. The first
run required detailed articles even when tracker bookings were current. The
second reported four partial booking refreshes in Hindi, English and Malayalam.
All six public freshness checks and the independent Drishyam comparison passed
after that second run. A subsequent source check refreshed every active tracker
in those three languages, and a full Hindi advance import also succeeded.

The subsequent diagnostic run identified a handoff bug: the rotating detail
refresh returned source metadata alone. Newly discovered tracker URLs and clocks
reached the catalogue while their verified booking rows stayed in the detail
document until the next import. Each retry could discover three more trackers
and repeat that failure. Detail refresh now returns its verified records, and
the catalogue publishes those booking rows immediately without replacing its
fresher collection headline figures. Older detail bookings cannot overwrite a
newer catalogue observation.

The workflow now retries unsuccessful or partial language imports up to three
times with five seconds between attempts, waits for the matching production
deployment, and allows enough job time for those bounded retries. Its import
response identifies delayed films by public ID and title. Persistent failures
still fail the job; notifications and the independent freshness/parity checks
remain enabled. Previous verified records remain available during source errors.
Only authenticated GitHub workflow attempts two and three can bypass a failed
import's 15-minute cooldown. They still respect active leases. Ordinary requests
retain the existing backoff; successful recovery clears the failure state.

Desktop Home uses one centered feed with Trending above it and aligned header
content. Desktop navigation labels are visible. These overrides apply only at
1024px and above. All six before/after phone screenshots at 320, 393 and 430px
in dark and light themes were byte-identical. Desktop checks at 1024, 1440 and
1920px in both themes showed aligned content and no horizontal overflow.

Validation: 134 box-office tests, 33 targeted box-office UI tests,
34 feed layout/action browser checks, TypeScript,
production/PWA build and build budget, YAML parsing and Bash syntax checks passed.
The broader feed suite had 11 double-tap failures (34 passed, one
skipped); two representative phone failures were reproduced with the new
stylesheet excluded. This change does not modify the gesture implementation.
Four further regressions cover same-import tracker discovery, older detail
observations, recovery during cooldown and active lease protection.
