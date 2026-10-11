# BookMyShow interest on movie details

Movie detail pages request this separate public-source section only for films
with a confirmed release date within the next six calendar months. The section
sits immediately below Movie details. TV, already released, undated and more
distant releases do not request it.

`GET /api/bookmyshow-interests?movie=<TMDB ID>` verifies the film using the existing
server TMDB key, then discovers public BookMyShow listings from six regional
upcoming catalogues. Counts are accepted only when the detail page's title,
release date, director and at least two cast members corroborate the same film.
Separate event IDs keep separate counts; they are never summed. Published
abbreviations and `+` signs are preserved rather than converted to exact totals.
Only languages explicitly visible in the film's header are shown.

The server caches counts and discovery for five days. Counts
refresh on demand when users view eligible movie pages; no background import or
new authentication provider is added. Simultaneous lookups are deduplicated.
When the existing `FIREBASE_SERVICE_ACCOUNT_JSON` is available, the server Admin
SDK persists the cache in `bookmyshow_interest_cache`. These documents are not
read or written by Firebase clients, so no new client rules are required. The
existing `TMDB_KEY` or `TMDB_API_KEY` supplies movie identity. No BookMyShow login,
private API, cookies or proxy is used.

Source failures back off for five days and retain a previous verified observation
for at most ten days, labelled Last checked. No source count is shown as zero when
unavailable. Released films stop showing counts even if their cache is fresh.
Movie metadata and FILMEE's own interest mutation and ticket run independently.

Public pages can change, omit films or reject server requests. This discovery
does not guarantee BookMyShow lists every upcoming movie, and a public source
block requires a supported data feed rather than bypassing the block. Live
source fetching must be verified before approving this integration for main.
The initial automated source tests use representative HTML built from observed
public labels, not a downloaded BookMyShow HTML capture.

Checks:

```sh
npx vitest run --config vitest.bookmyshow.config.ts
npm test -- tests/bookmyshow-interests.test.tsx tests/movie-interest-button.test.tsx
npm run typecheck
npm run build:verify
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npx playwright test tests/e2e/bookmyshow-interests.spec.ts --project=mobile-chromium --project=desktop-chromium
```
