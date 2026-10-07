# Email verification and account deletion

New email/password signups use Firebase's existing verification email template and hosted verification link. The account and minimal profile are created first; a pending account goes to `/verify-email` and cannot mount Filmee member pages. The member opens the email link, returns and selects **I've verified my email**. There is no numeric OTP or custom SMTP dependency. A send failure leaves the pending account available for resend, sign-out or deletion.

Profiles created before this rollout remain accessible. New profiles carry an immutable `requiresEmailVerification: true` field; only Firebase Auth supplies verified status. Reloading verification forces a fresh ID token before access. Client caches cannot provide proof of verification. Web and native signup paths use the same marker.

## Why deletion failed

The previous client cleanup queried notifications by `senderId`, although rules allow reads only by `recipientId`. Even an empty query is denied because it could return someone else's notifications. Cleanup could also delete data before Firebase Auth rejected a stale sign-in.

Deletion now reauthenticates with the current password and calls `deleteOwnAccount`. The callable accepts no target UID/password, takes the UID from Firebase's verified auth context, and requires a sign-in within five minutes. Pending verification accounts may call it too. Admin SDK cleanup removes UID-owned posts/replies, their post references, library items, predictions, sent/received notifications, follow edges, approval records, profile subcollections and the canonical profile photo, then the Auth identity. Pages are bounded and retries tolerate already-deleted records. A server-only UID deletion audit prevents a still-valid old token from recreating the profile. The public profile carries a deletion lock while cleanup runs; badge triggers skip locked/deleted members.

Legacy content without an immutable author UID is not deleted using a mutable username. A trusted ownership migration or support review is required for those records. Limited moderation/legal records and the minimal deletion audit are retained; other uploaded media with no trusted ownership path are not guessed from user-provided URLs. Cleanup is not one atomic transaction: if it fails partway, completed deletions remain permanent and the owner can retry. Contact support if an Auth failure after profile removal prevents restoring the account view.

## Firebase console deletions and stale email checks

Firebase Authentication and Firestore profiles are separate stores. Deleting a login in Authentication does not delete `users/{uid}` or its posts automatically. The old signup preflight treated any Firestore email match as an active Auth account, so an orphan profile could incorrectly reserve a deleted email. Signup and email changes now let Firebase Auth decide uniqueness; existing active Auth accounts still return `auth/email-already-in-use`. Reusing an email creates a new UID and does not inherit the old profile/content.

The new `cleanupDeletedAuthAccount` Auth deletion trigger runs the same UID-based cleanup for console/API deletions and retries failures. It verifies that the UID no longer exists in Auth before cleaning it, so an old delayed event cannot wipe a restored UID. Cleanup is asynchronous. Deletions made before this trigger is deployed do not receive retroactive cleanup; their old Firestore records need a trusted operator cleanup using the old UID, not an email match. Avoid deleting a newly registered user's profile when both profiles share an email.

A read-only deployment check on October 7, 2026 returned HTTP 404 for the project's `deleteOwnAccount` endpoint. Publishing or merging a Vercel website cannot create that endpoint. The frontend now reports that account deletion is temporarily unavailable when the callable is missing, preserving the account.

## Deploy the backend separately

Use `preview/account-deletion-deploy`, created from main commit `c0979edb7b4c636da090a161bfd3232dd1f917e0`. A fresh anonymous callable check on October 7 confirmed that `deleteOwnAccount` still returns HTTP 404. The website code is already on main; the missing backend deployment is blocking user deletion.

In a terminal in the directory containing `firebase.json`, sign in to the Firebase project owner's account and run the scoped deployment:

```sh
npx firebase-tools login
npm run deploy:account-deletion
```

The command installs the locked function dependencies, runs the backend tests, deploys only `deleteOwnAccount`, `cleanupDeletedAuthAccount` and `syncBadgeReviewStats`, and checks the live callable. It fails if the endpoint is missing or does not reject an anonymous request with Firebase's `UNAUTHENTICATED` response. It does not send credentials or a target UID, and cannot delete an account. Run `npm run check:account-deletion` independently for a read-only endpoint check. This reachability check does not establish that authenticated cleanup succeeds; the disposable-account check below remains necessary.

The owner connected Firebase successfully on October 7 and project access was verified. The scoped deployment then failed before uploading the functions: Google reported that billing account `189206881970` is not open and refused to enable `cloudscheduler.googleapis.com`. This number is the Firebase project number. Firebase's CLI discovers the existing scheduler export while analyzing the default codebase even with the three-function deployment filter. Reactivate/link the project's billing account and ensure the Firebase Blaze plan is active, then retry the scoped command. Billing configuration must be completed by the owner; the deployment attempt did not create the deletion callable. Only the existing `tmdbProxy` function was listed before this attempt.

Confirm all three functions are shown in Firebase Console → Functions, then test a disposable account you own from the preview. A missing function must report unavailability, a wrong password must preserve the account, and successful deletion must remove the Auth user and its UID-owned profile. Also test deleting a separate disposable account from Authentication → Users and waiting for its Firestore profile to be cleaned. This deploy command does not publish the website to main or switch Firestore/Storage rules.

## Deployment requirements

A Vercel preview deploys the website only. It does **not** deploy Firebase functions, Firestore rules, Storage rules, or the mobile application. Until the callable is deployed, preview deletion cannot complete against the real project. Until rules are deployed, verification gating is enforced by the UI only.

The owner-provided Firebase login is now configured in this workspace; GitHub commits and preview publishing use `vikramrathore0713`. Keep this as a draft preview until billing, deployment and live deletion validation are resolved. Production client and rules changes require the owner's approved rollout.

1. The earlier rules-emulator download was blocked by network policy. This deployment follow-up did not rerun the emulator check; no new rules-emulator result is claimed.
2. Run the isolated demo-project check (it refuses production hosts):
   ```sh
   FIREBASE_EMULATORS_PATH=/tmp/filmee-verification-emulators npx firebase emulators:exec --only firestore,storage --project demo-filmee --config firebase.verification-tests.json 'node scripts/check-email-verification-rules.mjs'
   ```
3. Reactivate/link the project's billing account, then run `npm run deploy:account-deletion` using the connected Firebase owner identity. Then test deletion from the preview using a disposable account you own.
4. After preview approval, coordinate the approved client deployment and new Firestore/Storage rules. Old signup clients omit the required marker and will be rejected by the new create rule. Do not switch rules while only the old client is live. Firebase may prompt to grant the Storage service agent access to Firestore for the cross-service checks.
5. Verify a real inbox: create a new account, receive Firebase's current template, confirm the link, return and check verification. Confirm refresh/deep links stay gated beforehand. Delete both a pending and a verified disposable account after checking the password failure path. Confirm established members still sign in normally.

## Automated validation

- Web unit suites cover verification status, send deduplication/cooldown and recovery, token refresh, signup publication and stale-session races.
- Deletion service tests verify reauthentication precedes cleanup and credentials/target identity are never included in the callable payload.
- Server tests cover pending-owner deletion, another-user targeting, stale sessions, unrelated/private notifications, UID ownership, pagination and cleanup retry.
- Desktop/mobile Chromium tests use controlled Firebase providers to exercise the actual signup, router, refresh/deep-link gate, resend, check, sign-out and deletion screens. These are UI integration tests, not real email delivery, deployed-function or physical-device tests.
