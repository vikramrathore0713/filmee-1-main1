# Since Your Last Visit

The widget is optional. Set `PERSONAL_TRACKER_DISABLED=1` on the server to stop issuing proofs and serving private reads or writes. Set `VITE_PERSONAL_TRACKER=off` for a build without the widget. Redeploy after changing environment variables. Existing cached pages can show the card until refreshed.

## Data flow

- Public detail responses include signed observations derived from the same cached report. Catalog responses omit them. The widget makes no source requests. It verifies that the displayed values match before using an observation.
- A slot identifies a movie, report, territory, language, period and blocked-seat choice. The scope fingerprint additionally covers the source, currency, release and definition. Change the definition identifier when a provider or methodology changes without a URL change.
- Each visit freezes the last session's final snapshot. The latest valid observation advances independently. The inactivity threshold in `shared/personalVisit.js` defaults to 30 minutes. A changed scope restarts tracking. Older reports and delayed feeds cannot replace a newer baseline. Records older than 90 days are ignored on return.
- Guests use optional browser storage. Global Privacy Control, Do Not Track and storage failures limit guest tracking to memory. Signing up through the card carries the selected slot and internal return path through FILMEE authentication for up to one hour.
- Authenticated sync uses a private, uncached POST on the existing box-office endpoint. The server checks a Firebase ID token and the account state, verifies HMAC proofs and derives the record path from the token UID. Anonymous visit times are approximate client hints. The service accepts only signed amounts and prioritizes existing account history. An optional server-only `PERSONAL_TRACKER_SECRET` of at least 32 random characters overrides the domain-separated key derived from the existing Firebase service credential. Key rotation invalidates outstanding proofs. Production and preview use separate proofs and record keys.
- Firestore stores one document at `users/{uid}/personal_visits/{hash}` per environment and slot. The Admin SDK transaction uses direct document IDs. No migration or composite index is required. Existing default-deny rules cover this path and the explicit deny documents that policy. Existing recursive user deletion removes the records. Normal same-session sync writes are limited to one per five minutes per slot. Other devices can lag by that interval.
- GA4 events use only the movie ID, tracker type, visitor state, CTA variant and registration source. Signup completion is inferred from Firebase account creation time after the CTA. A returning user who signs into an older account is not counted as a signup.

## Verification

Run `npm run test:box-office`, `npx vitest run tests/personal-tracker.test.tsx`, `npx playwright test personal-tracker king-overseas`, `npm run typecheck` and `npm run build:verify`. For live review, open the same detail URL after 30 minutes of inactivity in the same browser. Only fresh reports with comparable definitions can unlock figures.
