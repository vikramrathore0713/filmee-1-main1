# Spark box office pilot

Base: latest main `1946dac` (PR49: centered card headers and protected rating contrast). New branch: `preview/box-office-spark`. Main remains unchanged pending preview approval.

## Native feature

The homepage banknote button replaces the projector in its existing 44px touch target and uses the existing 20px Lucide icon / 1.75 stroke, colors, pressed state and focus ring. Other header controls and bottom navigation stay in place. The home tour now describes Box Office. Landing and detail routes use the retained native route shell, including scroll restoration, reduced-motion behavior and accessible route announcements. The verified matching movie page has a Box Office action.

The 2026 landing contains only Drishyam 3: The Conclusion. Verified FILMEE/TMDB ID: 1269325 (Drishyam: The Conclusion; 2 October 2026; Vijay Salgaonkar story). It is not the other 2026 Drishyam 3 movie, TMDB 847742. Artwork comes unchanged from TMDB. No Sacnilk artwork, iframe or website layout is used.

Worldwide gross is the headline; India net, India gross and overseas gross are separate. Daily Hindi net has a native chart and expandable accessible table. Missing values are unavailable; no tax-derived figures, fabricated days or combined overlapping totals. Advance booking gross and its tracked occupancy/tickets/shows have a separate expandable list; these are not added to collection totals. Final and open booking labels are copied from the source's explicit snapshot statuses, and are not applied to headline collection totals.

## Verified source and import

Listing discovery: https://www.sacnilk.com/entertainmenttopbar/Box_Office_Collection?hl=en

Discovered and verified detail: https://www.sacnilk.com/movie/drishyam_3_hindi_2026

Advance link discovered on that detail page: https://www.sacnilk.com/livetracker/drishyam_3_hindi_2026_Advance-Booking-Live

The source adapter uses ordinary backend requests: JSON-LD verifies the exact title and release date, labeled cards supply four totals, version-labeled daily rows supply six Hindi net figures, and the page's explicit chart data supplies six daily gross figures. The linked tracker's embedded JSON supplies thirteen show-date booking observations with full precision. No browser rendering or premium-only tracked collection endpoint is required.

The committed `server/box-office/pilot-snapshot.json` is a real initial import, not a fixture. Its timestamp and canonical source URLs record provenance. The script `npm run import:box-office` refreshes it using source discovery and a verified TMDB match (needs server TMDB_KEY or TMDB_API_KEY). Fixtures are isolated in tests/fixtures/box-office. The snapshot's four totals were ₹366.5 crore worldwide gross, ₹232.5 crore India net, ₹279 crore India gross, ₹87.5 crore overseas gross. Six daily net rows were 62, 53.5, 61, 21, 19.5, 15.5 crore. Day 7 net was not present and is not invented.

## Storage and protections

Vercel API `/api/box-office` serves FILMEE's stored dataset. The browser never fetches Sacnilk. Firebase Admin SDK is server-only and uses `FIREBASE_SERVICE_ACCOUNT_JSON`, configured in Vercel Preview and Production. No Firebase Functions, Cloud Scheduler, Cloud Storage or Blaze upgrade is required. Firestore's existing rules deny client access to the new collection; only the backend reads and writes it.

One compact Firestore document `box_office/pilot` stores the source record, deterministic collection records and a fifty-entry correction history. This fits far below Spark's document/quota limits for one pilot. It separates currencies, units, territories, language and daily/cumulative scope in each identity. An unchanged import does not duplicate records/history. Changes update existing identities; missing individual fields retain their earlier valid value and original per-record import time rather than replacing them with zero. Explicit amount, status and booking observation corrections are audited. Last checked, last successful fetch and the source's explicit page modification time are independent.

On first backend access with credentials, an atomic transaction seeds the verified bundled import only if no stored source or active lease exists. Existing data is never overwritten by this migration. GET cannot accept collection values from clients. A missing credential or database outage falls back to the verified snapshot, clearly identified; amounts are not fabricated. Source/import errors keep the last successful stored dataset.

POST ingestion accepts a short-lived signed GitHub Actions OIDC identity, restricted to our exact repository, workflow, main/preview branch, audience, issuer and schedule/manual-dispatch event. The server validates the RSA signature using the issuer's keys; pull-request refs and forged/expired tokens are rejected. An optional server-only BOX_OFFICE_INGEST_SECRET of at least 32 characters permits operator testing; it is not needed for the hourly workflow and must never enter client env variables.

Firestore transaction leases prevent overlapping jobs. Source requests have a forty-second overall deadline, per-request timeouts, a size limit and at most two attempts with a short delay. After failure, jobs back off for 15, 30, then 60 minutes (capped); valid amounts are preserved. Reads use short Vercel CDN caching to reduce Firestore reads. Costs depend on overall project use, but this feature introduces no paid service and the pilot's hourly writes are a small fraction of Spark's allowance.

## Hourly refresh (user's revised cadence)

The user requested an hourly backend check instead of the original 15-minute schedule. `.github/workflows/box-office-refresh.yml` triggers the protected Vercel endpoint hourly at minute 17 UTC (`17 * * * *`), with workflow concurrency and a two-minute timeout. A short-lived GitHub OIDC identity eliminates scheduler passwords and extra provider accounts.

About 720 short Linux runner jobs per 30-day month can fit in a private repository's 2,000 included GitHub Actions minutes, provided other workflows leave enough allowance. Job duration is billed by rounded minutes; usage must stay within the account's remaining free allocation. GitHub can delay or skip scheduled jobs, so this is periodic refresh rather than a guarantee of exact execution times.

Schedules run only from default main. The workflow cannot become automatically active until this preview is approved and merged. After merge:

1. Confirm `FIREBASE_SERVICE_ACCOUNT_JSON` is configured for Production and the approved main deployment is ready.
2. In GitHub Actions, open **Refresh Filmee box office** and **Run workflow** on main. Confirm a successful import and Firestore-backed GET response.
3. Verify the first scheduled run after minute 17. Only an actual successful `schedule` event stamps `lastScheduledImportAt` and enables the UI's hourly-refresh label. A manual run alone does not claim that the schedule works.

Before approval, manual workflow dispatch on the preview can test the job if GitHub makes that workflow available; Vercel deployment protection may require a bypass configuration. Production/main is not modified to enable an early test. If default-branch workflow discovery blocks preview dispatch, this is an explicit remaining verification step, not a working automatic schedule claim.

## Validation

Focused server checks cover exact discovery/title/year, units and precision, source totals and daily figures, missing fields, deterministic identity/idempotence, corrected figures and occupancy, bounded history, lease concurrency, failure retention/backoff, bounded retries, protected writes and signed OIDC restrictions. Browser checks cover the actual banknote control, native navigation, real imported totals, chart/table content, missing-value and unavailable/retry states, home scroll/mount preservation, and 320px layout including expanded booking observations. Build/type validation also runs. Physical Safari is not available in this workspace.

Confirmed local validation: 16 focused backend checks, 12 browser checks (6 desktop Chromium and 6 mobile Chromium), web type checking and production build/budget checks passed. Preview deployed successfully through Vercel. Initial import timestamp: 2026-10-08T01:53:07.396Z. Preview protection has been disabled for verification and deployed Firestore persistence is verified; the hourly workflow awaits approval into default main and its first scheduled execution.

After preview access was enabled, the deployed GET API returned HTTP 200 and unauthorized POST ingestion returned HTTP 401. The actual deployed native page was exercised in mobile Chromium: its daily table had seven rows including the header, all thirteen booking dates expanded successfully, no horizontal overflow occurred, and no page errors were reported. The pre-credential deployment served the real verified snapshot, correctly identified as such. A fresh preview deployment is required to load the newly selected Preview environment variable.

Deployed storage verification completed after the Preview credential was enabled and a fresh branch deployment loaded it. Two uncached GET requests returned HTTP 200 with `storage: firestore`, `stale: false` and 29 unique records. Every stored source field and collection record exactly matched the verified initial import; repeated reads left the dataset unchanged. An unauthenticated POST still returned HTTP 401. The source fetch timestamp remains 2026-10-08T01:53:07.396Z: storing the import in Firestore does not falsely advance its source-check time. The remaining verification step is the protected refresh workflow after preview approval and merge into main.
