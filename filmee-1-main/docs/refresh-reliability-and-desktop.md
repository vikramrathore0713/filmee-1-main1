# Refresh reliability and desktop layout

The October 13 verification runs on `71b567f` and `a41d0c4` sent GitHub
failure emails because the single import job exited unsuccessfully. The first
run required detailed articles even when tracker bookings were current. The
second reported four partial booking refreshes in Hindi, English and Malayalam.
All six public freshness checks and the independent Drishyam comparison passed
after that second run. A subsequent source check refreshed every active tracker
in those three languages, and a full Hindi advance import also succeeded.

The workflow now retries unsuccessful or partial language imports up to three
times with five seconds between attempts, waits for the matching production
deployment, and allows enough job time for those bounded retries. Its import
response identifies delayed films by public ID and title. Persistent failures
still fail the job; notifications and the independent freshness/parity checks
remain enabled. Previous verified records remain available during source errors.

Desktop Home uses one centered feed with Trending above it and aligned header
content. Desktop navigation labels are visible. These overrides apply only at
1024px and above. All six before/after phone screenshots at 320, 393 and 430px
in dark and light themes were byte-identical. Desktop checks at 1024, 1440 and
1920px in both themes showed aligned content and no horizontal overflow.

Validation: 130 box-office tests, 34 feed layout/action browser checks, TypeScript,
production/PWA build and build budget, YAML parsing and Bash syntax checks passed.
The broader feed suite had 11 existing double-tap failures (34 passed, one
skipped); two representative phone failures were reproduced with the new
stylesheet excluded. This change does not modify the gesture implementation.
