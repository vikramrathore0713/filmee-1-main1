# Filmee Predict

## Product and repository audit

The existing React 19 / TypeScript / Vite application uses React Router's retained route outlet, Firebase email/password authentication, verified-email onboarding, Firestore, public profile documents and lazy Firebase Analytics. It has no configured OAuth provider. The Indian Box Office catalogue and BMS Tracker are separate screens. The existing trophy raffle and sealed movie-theory `PredictionVault` use different data and remain intact.

The canonical movie pool is `server/bookmyshow/tracker.js:readTracker`: it reconciles the prepared `bookmyshow_tracker/current` publication with verified BMS caches, keeps a 60-second server cache and rejects snapshots beyond the existing maximum age. Predictions ranks the entire eligible upcoming pool by each film's current saved prediction count, highest first, before selecting five. Equal prediction counts retain the stable BMS tie breaks through `rankTracker`; BMS Interest's own rankings are unchanged. Known release-day/released films are filtered before ranking. Visible cards re-sort and renumber as their public aggregate counts update, retaining canonical keys and drafts. IDs are canonical TMDB movie IDs; event IDs and release snapshots detect identity/timing changes. No titles, participant predictions or totals are invented.

## Interface and routes

- `/box-office` defaults to Collections. The query `?tab=predictions` opens Predict. Collections stays mounted after its first visit; tab changes use browser history and preserve filters/search/data. Direct Predict entry avoids an unnecessary collections fetch.
- Discovery uses BMS-style compact poster rows. Each row expands inline into its slider, a three-column, two-row verdict grid and selection controls. Multiple movies can be selected independently. Saved cards show a visible **View others’ predictions** action even when collapsed. It opens that movie’s community list directly in the card, with usernames, opening amounts and verdicts. Other films remain locked; no detail-page round trip is required.
- `/box-office/predict/:movieId` is the stable movie URL, initially expanded. It survives discovery-rank changes.
- `/box-office/predict/mine` paginates the signed-in member's saved films, including films no longer in the Top 5. The existing own-profile predictions area links here.
- `/box-office/predict/manage` is the cutoff editor for existing Filmee administrators. It also accepts a canonical movie ID to revisit a saved challenge outside the Top 5.
- Existing movie pages show a compact entry only for an accepting challenge or the member's saved prediction. Navigation icons and the raffle are unchanged.

Opening amounts are **first-day India net only**, ₹1–300 crore in ₹0.5 crore steps, stored as integer lakh (100 lakh = ₹1 crore). Verdicts describe the **lifetime theatrical run**: FLOP, AVERAGE, HIT, SUPER HIT, BLOCKBUSTER, ATBB. Configuration and formatting are centralized in `utils/predict.js`.

The screenshot-matched layout uses compact charcoal rows, prominent opening amounts and Saved/Unsaved status, a saved-progress bar, a lavender-gradient amount panel, and a thin custom-styled native range with a white oval thumb. Fine-tune buttons adjust by −10, −1, +1 and +10 crore without losing half-crore precision; ₹25/50/100/150 presets confirm an explicit amount. Six exclusive verdict buttons use the reference three-by-two outlined grid and accessible radio-group semantics, including arrow/Home/End keyboard navigation. Programmatic focus scrolling is immediate while Predict has focus so it does not race Safari taps; native touch scrolling and accordion motion remain intact. A card’s Save prediction action submits only that film through the existing authenticated batch API; the end-of-list panel still submits any selected complete films together. Saved progress updates from successful write results immediately, before the follow-up read. Successful cards and progress provide visible confirmation with a screen-reader announcement; partial failures remain visible.

Accordion, number, progress and press transitions use the existing Framer Motion/CSS stack at 200–240 ms with reduced-motion support. Haptics reuse the existing native bridge and fail silently on unsupported browsers. The amount panel can explicitly confirm an untouched default; it never silently joins submission. Release/cutoff information remains available to assistive technology and is visible when a challenge is closed. The account-choice popup, auth redirects, expiry policy, server locking and per-movie community authorization are unchanged.

## Persistence and schema migration

Firestore is schemaless, so there is no SQL migration, destructive backfill or import. New namespaces are initialized on demand:

| Path | Purpose |
| --- | --- |
| `predict_challenges/{movieId}` | Permanent canonical film identity, release snapshot, timing policy, explicit deadline, revision and independent opening/verdict result fields |
| `predict_members/{uid}/entries/{movieId}` | One current prediction per member/film/metric, integer opening amount, verdict, original submittedAt, updatedAt, version, edit count and movie snapshot |
| `predict_members/{uid}/entries/{movieId}/edits/{version}` | Previous values and replacement time; original submission timestamp is retained |
| `predict_members/{uid}/requests/{requestId}` | Atomic idempotency receipt, request digest, result and expiry timestamp |
| `predict_members/{uid}` | Bounded authenticated request rate metadata |
| `predict_communities/{movieId}/entries/{sha256(uid)}` | Atomically mirrored per-film entries, read only after server membership checks |

Both `firestore.rules` and `firestore.spark-deletion.rules` explicitly deny **all client reads and writes** under the three namespaces. Firebase Admin is used only in the server API. The pre-existing unmatched-path default deny also protects these namespaces before the explicit rules are deployed. No client-side access grant or composite index is required: lists query a path-scoped subcollection ordered by submittedAt and document ID using standard single-field indexes. Keep Firestore automatic single-field indexing enabled for submittedAt.

Challenges for currently ranked films with a known future release date are created atomically using the user-approved **11:59 PM IST on the previous day** policy (the final millisecond of that minute). Unknown dates remain draft-only until an administrator supplies verified timing. No fictional first-show time is stored for the date policy. An event ID or release-date change pauses submissions until reviewed. Administrators can record a verified earlier preview/show and cutoff; expired challenges cannot be reopened. All writes recheck current canonical metadata, database profile, revision/version and server time. Saved data is never reassigned or deleted because rankings change.

Receipts include an expiresAt Firestore timestamp. TTL cleanup is optional; without TTL they continue protecting against duplicate requests. If enabling a `requests` collection-group TTL policy, first confirm there are no unrelated collections using that name. The browser intent expires after 24 hours; drafts expire after seven days. The web account-deletion flow removes predictions, community mirrors, history and receipts after the existing immutable deletion marker and recent Firebase reauthentication. Community rows always exclude deleted, restricted, private/deactivated or incomplete profiles, including accounts deleted from older clients.

## API and authorization

All operations use `/api/predict`; responses are private/no-store and vary by Authorization.

| Method / action | Access |
| --- | --- |
| GET `discovery` | Public canonical Top 5 and challenge metadata only |
| GET `movie&movie=...` | Public stable movie/challenge metadata only |
| GET `own&movies=...` | Authenticated caller's entries, at most five IDs |
| GET `mine&cursor=...` | Authenticated caller's history, 20 rows/page |
| GET `community&movie=...&cursor=...` | Authenticated caller must already have an active entry for this exact movie, 20 rows/page |
| POST `submit` | Verified authenticated caller; 1–5 complete inputs, strict allowlists, idempotent request ID and optimistic versions |
| POST `configure` | Existing server-verified administrator, explicit IST-derived timestamps and source note |
| POST `delete-account-data` | Recently reauthenticated owner with an existing immutable account-deletion marker; no client UID accepted |

Identity comes exclusively from a verified, revocation-checked Firebase ID token. Client-supplied user IDs/extra write fields, invalid verdicts, fractional integer units and out-of-range amounts are rejected. Profiles are checked again inside write transactions. A per-account transaction limits authenticated operations to 40/minute; 429 responses include Retry-After. Community authorization occurs **before** reading the film's list. Submitting Film A provides no access to Film B, including direct requests. Pagination uses validated opaque cursors. Responses contain only the existing public username/display name/avatar and forecast fields; no emails, phone numbers or auth data. There is no client Firestore query, realtime feed, shared private response cache, aggregate forecast or export bypass.

## Authentication and state

`utils/predictDraft.ts` is a shared external store with bounded localStorage persistence, seven-day drafts and a 24-hour explicitly requested submission snapshot. It stores no tokens or passwords. Slider writes are debounced; the Submit intent is flushed and checked before leaving for login. Cancel removes intent while retaining editable values. Login/signup links preserve the existing return route; a pending intent also survives full-page reload and delayed email verification. Existing email/password signup and verified-email infrastructure is reused. A future OAuth provider can return to the same route/intent mechanism; no new OAuth provider has been configured.

Submit first opens the existing accessible modal with **Create account** and **Log in** actions; each opens its corresponding existing auth route. Dismissing it leaves drafts intact without arming auto-submit. The modal history layer closes before routing, preserving browser Back and scroll restoration. An intent sent through authentication remains explicitly awaitingAuth until a successful login/signup callback; an already-rendered but expired session cannot race that callback and submit early.

Only a prior Submit intent triggers automatic saving. It binds to the authenticated account and uses one request UUID, shared in-flight suppression, server receipts and version checks. Ordinary login with a draft never submits. Partial closure saves remaining eligible films and reports the closed film; failed drafts survive. Network retry reuses the original request ID. Edits preserve original submission times and audit previous values. Newly saved cards cannot accidentally rejoin the batch.

Saved-entry read errors no longer permanently disable Submit. Real 401s expose the same account-choice recovery while preserving selections; temporary provider/read failures remain retryable. Saved reads are cancelled while a submission runs to prevent an earlier response from replacing freshly saved entries. The server initializes an explicit Firebase project, passes the same Admin app to Auth, and lazily loads Auth through a traceable CommonJS require. Revocation checks remain enabled. Only recognized invalid/revoked/expired token errors become 401; SDK initialization, IAM and provider failures become 503 with safe server-side error-code diagnostics (no tokens or provider messages).

Analytics use existing lazy Firebase Analytics, with no private payloads: tab, slider, verdict, movie completion, submit click, auth start/completion, saved/edited, per-movie unlock/list viewed. A browser-scoped participant marker attributes subsequent successful review/discussion publication within 30 days; post IDs serve only as local deduplication keys. Analytics failure never blocks interaction.

## Results and future scoring

### Upcoming films with a TBA release date

Verified upcoming films in the canonical tracker may accept predictions before a release date is announced. Their server-created challenge uses `pending_release_date` with a real opening timestamp and null release date, deadline and first-show time. Nothing invents a release date. Spirit uses this policy while its stored release date is TBA. Invalid/unverified movies and missing current tracker identities remain closed.

When the first valid release date arrives, discovery, stable movie links and the submission transaction adopt the existing previous-day 23:59:59.999 IST cutoff. The transaction verifies the current source identity and pause state, preserves existing picks, increments the challenge revision, and rejects new entries or edits at/past cutoff even if the browser has not reloaded. Explicitly paused or already dated challenges retain the existing review/lock behavior; future changes to an established release date do not silently extend predictions.

### Community opening average

Each prediction card shows the anonymous **Community average** of opening-day India net picks, including to guests and members who already saved a prediction or open a direct movie link. A compact **Total X** displays the number of current saved predictions for that film, including a verified zero. The current amount is calculated by Firestore's count/average aggregation across the entire server-owned movie community, not a page of participants. Existing predictions are included immediately, and a user's edited entry replaces their previous amount. Account deletion removes the mirror and therefore its contribution. Zero entries show no average. There is no new backfill, aggregate counter, rules permission, scheduled job or client access to participant documents.

The bounded public `GET /api/predict?action=averages&movies=…` accepts at most five unique valid challenge IDs and returns only movie ID, prediction count and average in lakh. It does not unlock the individual community list. Responses bypass browser/CDN caching. Visible cards recheck every five seconds after the previous request finishes, immediately after a saved version changes, and on focus/reconnect. Background and unmounted views stop polling; failures retain the last successful value and retry automatically. Amounts use the existing rupee/crore formatter with up to two decimal places.

Discovery additionally requests `total=1` on that same aggregate call. The response includes `totalPredictions`, counted from each configured film's current community mirrors, including films outside the current Top 5. Requested film counts are reused; only other configured films need a separate count aggregation. The introduction displays **Total X predictions across all films**. This counts predictions, not unique people across movies, and excludes duplicate member copies, edits and request receipts. Loading or failed initial checks display a dash; later failures preserve verified counts. Other callers, including FILMEE Interest, keep the existing bounded response and request cost.

The requested aggregate is deliberately public for any nonempty group, including a single prediction; no participant identity is exposed. For a one-person group the average is naturally that submitted amount. Individual profiles and community records retain their existing submission/authentication gate. The current Spark deletion API removes prediction mirrors before deleting Auth. The optional legacy callable/Auth-trigger cleanup now removes those mirrors and member history too, with retry-safe ordering; this optional code only applies to projects where those Cloud Functions are deployed and is not required for the Spark feature.

The challenge stores actualOpeningLakh and actualVerdict separately, initially null with resultStatus unresolved. There is no fabricated scoring or verdict inference. Before enabling future result resolution, record the opening-day **India net** figure and its verified source independently from the lifetime verdict. Lifetime verdicts require a documented editorial source/methodology applied consistently across films, including the basis of recovery/budget/distribution, and provenance/revision history; worldwide gross alone cannot establish HIT/FLOP. Leaderboards and automatic result resolution are intentionally outside this MVP.

## Validation and deployment

Commands:

```sh
npm run typecheck
npm run test:predict
npm run test:predict-rules
npm run test:box-office
npm run build:verify
npx playwright test tests/e2e/predict.spec.ts --project=desktop-chromium --project=mobile-chromium --project=mobile-webkit
```

`test:predict` covers canonical ranking, released/unknown dates, cutoff creation/changes, authentication, precision, partial/all-five batches, duplicates/concurrent edits, locks, retained identities, per-film authorization, pagination/privacy, throttling, account deletion and auth draft expiry. Browser tests use actual app UI/auth routes with isolated **browser-only** test fixtures, never production account or participant writes. They cover signup/verification/reload, cancellation, no unintended auto-submit, inline expansion, same-ID retries, partial closures, My Predictions, collections retention, keyboard and pointer range controls, six exclusive verdicts, per-card saves and immediate progress, navigation clearance and 320/360/375/390/430/1024 widths. The `Filmee Predict checks` PR workflow additionally runs the Firestore emulator and Chromium/WebKit browsers without production credentials.

The Vercel preview must have the existing **server-only** FIREBASE_SERVICE_ACCOUNT_JSON credential for project filmee-1-61498837-5c8e4, the app's existing Firebase web configuration and access to the canonical BMS Tracker. Reuse BMS_TRACKER_WINDOW_DAYS when configured (default 120), matching the tracker. There are no new client secrets, authentication providers, paid services or scheduled jobs. Administrators need their existing trusted isAdmin profile flag; the UI cannot grant it.

The application pins Node **24.x**, matching CI, and Firebase Admin **13.10.0** with its compatible JWKS dependency. The newer Admin dependency chain required loading an ESM-only jose release through CommonJS; the deployed serverless runtime rejected that with ERR_REQUIRE_ESM even after selecting Node 24. A native-runtime regression explicitly disables require(esm) and loads the real Auth SDK, alongside local revocation/disabled-account checks. The deployed smoke check must reject a forged token with 401, rather than treating a broken verifier as a successful security check or an expired member session. Signature and revocation verification remain delegated to Firebase Admin, with no custom token-verification fallback.

Deploy the reviewed explicit Firestore rules using the existing project/rules workflow after approval; they grant no additional access. No backfill, movie duplication or fake participant seed is required. Verify live preview signup/save with an authorized real account before main approval. Local server/auth tests inject identities and an in-memory transactional store; they do not claim a live Firebase write. If emulator/WebKit downloads are unavailable locally, use the PR CI results and report the limitation explicitly rather than claiming those checks ran.

The reference preview workflow also captures three public deployed views using real canonical BMS films and posters (compact list, heading/progress and expanded controls). It never creates an account, submits a prediction or requests locked community data. Saved-state and authentication interaction tests use isolated browser fixtures, not production participants. SUPER HIT extends the shared verdict allowlist and TypeScript union only; existing persisted verdicts and schema are retained.
# Saved prediction sharing

Saved cards in discovery and stable movie views expose a labeled **Share prediction** button with the same Send arrow as review posts and a minimum 44px touch target at the extreme right of the **View others’ predictions** row. The community toggle and Share are separate sibling controls, so sharing preserves the expanded list. My Predictions also exposes **Share prediction**. The lazy share sheet exports the saved version, never an unsaved edit or a community average. The poster-led artwork follows the supplied references: FILMEE branding, a large gradient **MY PREDICTION** India net opening amount, public `@username`, final theatrical verdict and stable public movie-prediction URL. Portrait (1080×1440) remains the default export. Optional Wide 16:9 is 1920×1080 and Story is 1080×1920. Canonical TMDB 16:9 backdrops are fetched by the existing movie ID and drawn fully within an artwork frame in every format. Portrait fallback artwork is letterboxed, never cropped. The existing review artwork loading/proxy and local Manrope fonts are reused. Missing artwork uses honest film-title typography; failed available artwork must be retried before export.

The same prepared File, native share/Save Image behavior and PNG-download fallback as review cards preserve iPhone gesture activation. Instagram opens the native chooser where supported, otherwise downloads for attachment. X web intents include text and the prediction URL, and download the PNG for manual attachment; web intents cannot upload local files. Copy link stays usable during artwork failure. OS share targets may omit the link, so the sheet explains copying it separately. No new route, API, database schema, credential or production participant is required. Individual community records retain their existing per-film authorization.

`tests/e2e/prediction-share.spec.ts` verifies actual canvas/PNG output, personal values, usernames, formats, unsaved-edit isolation, stable My Predictions sharing, retries, native payloads/cancellation, X attachment instructions and mobile controls. `render-prediction-share-preview.mjs` renders read-only CI examples from real BMS discovery and TMDB 16:9 backdrops; sample picks never enter the database.
