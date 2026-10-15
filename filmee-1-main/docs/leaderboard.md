# Ramayana voucher raffle

The Home trophy opens `/leaderboard`, now a list of Ramayana reviewers, not a score ranking or review feed. The prize is one ₹800 BookMyShow voucher. Entries open November 4, 2026 at 00:00 fixed EST (UTC−5), close at the end of November 30 EST, and the organizer draws on December 1. The API uses the half-open UTC interval `[2026-11-04T05:00Z, 2026-12-01T05:00Z)` and Firestore's immutable document creation time.

Only original movie reviews for the existing Ramayana TMDB identity 656908 qualify. Reviews appear automatically in the approval queue. Participants follow @filmeeweb on X and publish their Ramayana review card, Filmee review link and @filmeeweb tag on their public X timeline before closing. They send the X post URL to @teamfilmee on Filmee for manual verification. Opening the share sheet or X intent does not prove completion. X intent prepopulates the tag and link; members attach their saved review image themselves.

The existing @teamfilmee Firebase UID `fsvk8oEyojbDkvSWdM68LdNUGvA3` has **Approval** in its own profile's three-dot menu. It replaces @iamharryghai as the sole approver. Three confirmations cover the review card/link/timing, follow and tag. Approved reviews award ten participation points, capped at ten per member, with exactly one equal raffle entry per person. Additional reviews never increase chances. The public trophy list contains approved names only. Pending reviewers remain in @teamfilmee’s queue and can see their own pending status. All names remain available through search and pagination; no top-ten cap remains.

Approval records use the new contest ID and three verification flags. Legacy approvals cannot qualify. Review edits invalidate their content hash, deleted reviews and revoked approvals lose eligibility, and suspended/shadow-banned/incomplete profiles are excluded. No private account fields or review text are returned in the participant list.

## Draw

The approval page includes a wheel and the complete verified-name list. Every verified person gets one segment, including beyond displayed pages. Dense wheels cannot show arbitrarily many readable labels; the full name list always remains available. The draw refreshes the complete pool, uses Web Crypto rejection sampling for an unbiased index, and saves a single immutable `raffle_draws/ramayana-raffle-2026` record in a Firestore transaction **before** the animation. The record includes winner identity, pool size, SHA-256 pool digest, organizer and server draw time. Refreshing, competing tabs and transaction retries cannot replace the saved result. Storage failure leaves the draw unconfirmed and requires refreshing the saved result before retrying. Device time gates the UI; Firestore server time enforces the actual December 1 opening. The organizer confirms verification is complete before drawing; unverified people are excluded.

## Preview and permissions

Branch `preview/ramayana-voucher-raffle` starts at main `e7a8d5781a408ed36adf9d5e8f1dc778e96c55c3`, preserving PR #113 BMS recovery and PR #112 review artwork changes. The latest existing preview and most recent unmerged preview PR #110 were inspected; PR #110's publication lease/report recovery changes are unrelated to this new raffle work.

Both Firestore rules files include the new approver, proof flags, date gate and immutable draw permissions. **Vercel preview deployment does not publish these rules.** Keep shared production permissions unchanged until preview approval. Release the applicable rules after approval before accepting real approvals. Before November 4 even @teamfilmee cannot approve early. After the final draw verification changes are locked.

## Validation

Run focused leaderboard/raffle tests, review-sharing regressions, `npm run typecheck`, `npm run build:verify`, Playwright `leaderboard.spec.ts`, and `npm run test:leaderboard-rules`. Browser fixtures simulate November/December and writes; they never create real entries or a real winner. Live X follow/post verification is manual, not an API integration.

The preview also runs `.github/workflows/ramayana-raffle-checks.yml`: type checking, focused regressions, production/PWA build and Firestore emulator checks without production credentials. The emulator script compiles both unchanged rules files, then shifts only calendar constants inside the loopback `demo-filmee` emulator to exercise pre-launch, approval and post-close draw permissions. It tests rejection of the former owner, impersonated handles, incomplete proofs, early drawing and winner replacement, and restores the original rules after each file.

## Twenty-person preview test

On Vercel Preview builds and local development only, `/leaderboard/approval?raffleDemo=1` opens 20 dummy pending entries. Each card has sample proof prefilled and a one-click **Approve test entry** action. The trophy link shows approved names only; all 20 approvals unlock an immediate test spin without changing the real November/December dates. The same wheel and approval UI are used; demo records and the test winner live only in that browser's storage on the preview origin, never in Firebase. Reset test clears those 20 approvals and the test winner; Exit test restores the real-data view. Production builds disable the demo flag even if someone adds the URL query. The read-only trophy and internally guarded approval routes can be opened by guests; real write access still requires the authenticated @teamfilmee UID and Firestore rules.
