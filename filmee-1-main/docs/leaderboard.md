# Review leaderboard

The Home trophy opens `/leaderboard`. The first edition runs from October 31,
2026 at 00:00 IST through December 10, 2026 at the end of the day. First place
receives two movie tickets. Dialogs earn no points.

An original review earns 10 points after its author shares it and sends the
public Twitter/X post link to @iamharryghai for manual confirmation. Opening
the share sheet does not count as proof. The owner's own Profile menu contains
**Approval**, where the owner can open the review and post, confirm the match,
approve once, or revoke the approval.

The permission check uses the verified account ID, not its mutable username
or an administrator flag. Approval documents are separate from client-owned
reviews. Scoring uses Firestore's server creation time, so older reviews cannot
be backdated into the contest. A content hash invalidates approval when the
review text, rating, title, media or spoiler flag changes. Deleted reviews and
revoked approvals lose their points.

Only members with approved points occupy the ten positions. Unoccupied places
show `-`. Ties use the earlier publication of the last qualifying review, then
a stable account ID order. Pending reviews published before the deadline can
be verified after closing; the screen marks results as subject to verification.

## Deployment

Vercel deploys the page and read-only `/api/leaderboard` endpoint with the app.
The endpoint needs `FIREBASE_PROJECT_ID` and `FIREBASE_API_KEY`, or the existing
`VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_API_KEY` equivalents.

Deploy the included `firestore.rules` to the existing Firebase project when the
preview is approved for production, before accepting approvals or the October
31 launch. Git/Vercel publishing alone does not deploy Firestore rules. The
preview deliberately leaves the shared production rules and social data
unchanged. Before launch, the endpoint skips review and approval collection
reads and returns ten open positions.

## Checks

- `npm run typecheck`
- `npm run build:verify`
- `npm test`
- `npm run test:leaderboard-rules` (local `demo-filmee` emulator only)
- Playwright leaderboard, review share layout and Home share regression specs

Browser fixtures simulate ranked members and approval writes; they never
create live reviews or approvals. Production's leaderboard stays empty until
eligible reviews have been published and approved.
