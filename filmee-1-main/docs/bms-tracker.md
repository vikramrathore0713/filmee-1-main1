# Filmee public BMS Interest Tracker

The public `/bms-tracker` page reads a prepared leaderboard through the existing
`GET /api/bookmyshow-interests?tracker=1`. It never refreshes a source for a
visitor. Guests can sort, search, share and open existing `/movie/:id` details.
Home has a matching Flame entry immediately left of Trophy; the public
landing header also provides an entry for guests.
Only the landing entry uses Filmee's lavender accent and a gentle flame
animation. Reduced-motion preferences keep it still; Home retains the same
static, muted styling as its other header icons.

## Data and movie identity

The requested production source is the public Films Discourse BMS tracker.
The collector reads its complete upcoming movie pool, current totals and daily
and seven-day differences. Individual dated history verifies each difference;
missing or inconsistent history is `null` (displayed as —), never a false zero.
No source layouts, charts, branding or fabricated figures are shipped.

Filmee's existing BMS cache provides verified event-to-movie identities and
movie metadata. A small verified identity registry covers the nine current
source events, including Prabhas/Sandeep Reddy Vanga's Spirit (881903). No totals,
gains, posters or release dates are hardcoded. Missing/expired metadata is
refreshed through the same TMDB source used for Filmee's movie pages, then
stored in the existing `bookmyshow_interest_cache/movie-<id>` record. Unknown
new event identities are withheld and reported by the workflow for verification.

Eligibility uses Filmee's stored primary release date: India calendar today
through 120 days, inclusive. `BMS_TRACKER_WINDOW_DAYS` configures 1–365 days.
Already released and distant dated movies are excluded. Confirmed identities
in the source's upcoming pool without a stored date display Release date TBA,
as requested; a release date is never guessed.

## Persistent history

Daily history did not exist in the prior Filmee BMS cache. This feature adds
`bookmyshow_daily_snapshots/<movie>_<event>_<YYYY-MM-DD>` and seeds available
history from the source's actual dated count table. Its period is the source's
Asia/Kolkata calendar day. Historical pages provide dates, not precise capture
times: those dates remain dates, and `recordedAt` describes Filmee's actual
import time. We never invent historical capture timestamps. Gains compare
exact prior calendar days (one and seven days); gaps remain unavailable.

A Firestore transaction creates each movie/event/day once. Repeated counts
produce no duplicate; a changed source count is appended as an observation,
retaining earlier versions. No count from a different BMS event is combined.

`bookmyshow_tracker/current` stores the validated prepared pool and clocks.
An older source clock cannot replace a newer publication. Failures preserve
previous figures and mark the last publication delayed. Counts have a two-day
maximum age; stale status begins after 13 hours without a successful check,
or 30 hours without a source update. The UI shows only Filmee's last successful
publication time; the source update clock stays internal for validation.
Module reads cache for 60 seconds with a 2.5-second
Firestore deadline; public responses use a 60-second CDN cache. The browser
keeps a validated, bounded local copy and retries reads automatically.

## Refresh and authorization

`bms-tracker-refresh.yml` runs at `0 3,15 * * *`: **10 PM and 10 AM fixed EST
(UTC−5), year-round**, including daylight-saving months. GitHub Actions may
start cron jobs late; this is a configured schedule, not an exact-time SLA.
It also refreshes after a matching deployment for relevant pushes and can be
manually dispatched. Existing individual-movie BMS refresh stays at 07:00 IST.
There are no new paid data APIs or hosting upgrades.

The tracker job posts to the existing `/api/bookmyshow-refresh?tracker=1` with
a signed GitHub OIDC token. Its distinct audience (`filmee-bms-tracker`), exact
repository/workflow and explicit main/preview refs are required. Its token
cannot invoke the original BMS refresh path and vice versa. Browser clients
cannot invoke either private producer. New Firestore collections remain
private under the existing deny-by-default rules; the server returns only
public movie facts, counts and timestamps.

## Validation

Backend tests cover factual source parsing, exact dated comparisons, no-history
versus zero, immutable/idempotent corrections, prepared reads, eligibility,
three independent top-five rankings and OIDC claims. Browser tests cover the
actual public route and movie details, five phone/desktop widths, fixed 60×90
posters, header icon placement/styling, local tab switches, share/search,
light theme, loading/empty/network failures and automatic cached fallback.

## Existing files modified

- `App.tsx`: public native route.
- `components/Layout.tsx`: route title and prefetch entry.
- `pages/Home.tsx`: icon immediately left of trophy.
- `pages/Landing.tsx`: guest entry.
- `src/styles/home-now.css`: hide only the wordmark below 390px to preserve
  all five existing-size tap targets.
- `api/bookmyshow-interests.js`: cached public tracker branch.
- `api/bookmyshow-refresh.js`: separately authorized tracker publication branch.
- `server/bookmyshow/github-auth.js`: exact tracker workflow claims, retaining
  original single-movie refresh authorization.
- `server/bookmyshow/service.js`: persist already fetched Filmee movie metadata.
- `vitest.bookmyshow.config.ts`: include the tracker backend tests.

New files provide the tracker page/styles/button, source adapter, prepared
publisher/read cache, shared ranking/validation utilities, client reader,
twice-daily workflow and script, documentation and targeted tests/fixtures.
