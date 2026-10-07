# Email verification and account deletion

New email/password signups use Firebase's existing verification email template and hosted verification link. Pending members go to `/verify-email`; established profiles remain accessible. New profiles carry an immutable `requiresEmailVerification: true` field. Only Firebase Auth supplies verified status, and checking verification refreshes the ID token.

## Spark-compatible account deletion

The previous website called `deleteOwnAccount`, but the callable was never deployed: it returned HTTP 404. The owner connected Firebase on October 7, 2026; the deployment was rejected because project billing was inactive. Account deletion now uses Firebase Authentication and Firestore directly, which work on Spark. It does not depend on Cloud Functions, Cloud Scheduler, Admin SDK credentials or a Blaze upgrade.

1. Confirm the current password and refresh the Firebase token before any cleanup.
2. Create an immutable deletion marker for the authenticated UID and lock its profile. Rules require a sign-in within five minutes and prevent deleting another account, modifying the marker or resuming normal activity.
3. Remove UID-owned posts, reviews, replies, movie lists, predictions, sent/received notifications, inbound/outbound follows, approval records and known badge-day records in pages of 100. Remove replies/reposts associated with owned posts while the parent still exists, so rules can verify ownership.
4. Remove the public profile, then call Firebase Auth `deleteUser` for the same account. Clear local session state only after Auth succeeds.

Interrupted cleanup is retryable. A pending profile or a missing profile with an owner deletion marker opens **Finish deleting your account** after refresh or sign-in. Reconfirming the password resumes cleanup. Completed deletions are permanent. The marker blocks an old token from recreating the profile or posting again. Predictions can be deleted only after irreversibly marking the entire account for deletion, preserving the contest's anti-cheat behavior for active members.

No ownership is inferred from a mutable username. Legacy records without an immutable UID require trusted operator review. Limited moderation/legal records and the minimal deletion marker remain. Spark deletion does not depend on Cloud Storage, which can be inaccessible without active billing; existing uploaded media and unknown legacy subcollections require separate trusted cleanup. Firebase Console Auth deletion on Spark does not automatically clean Firestore: use Filmee's user deletion flow or perform operator cleanup for that UID. Old Auth deletion events are not retroactively processed.

## Deploy the compatible Firestore rules

`firestore.spark-deletion.rules` starts from the rules actually deployed on October 7 and adds owner deletion permissions, the account lock and compressed-photo storage. It preserves existing signup/verification behavior. `firestore.rules` includes the same permissions alongside the newer verification policy already in source. Deploy the Spark-specific configuration for this fix so an unrelated verification/Storage rollout is not bundled with deletion. The user approved this scoped deployment and the compatible rules were successfully released on October 7, 2026.

```sh
npx firebase-tools login
npm run deploy:account-deletion
```

The command tests the Spark rules in the isolated `demo-filmee` emulator, then deploys only Firestore rules to `filmee-1-61498837-5c8e4`. No paid functions, Storage rules, hosting, indexes or main-branch changes are deployed. Web changes publish through `vikramrathore0713` on `preview/account-deletion-deploy`; main remains unchanged until preview approval. Native source uses the same cleanup implementation, but a website preview does not distribute a native update.

## Verification and limits

- Owner rules tests cover fresh/unverified owners, immutable markers, expired sign-ins, a forged target UID, unrelated private data, 205-item pagination, dependent replies/reposts and interrupted deletion retries.
- Web service tests verify reauthentication precedes cleanup, cleanup precedes Auth deletion, wrong passwords preserve data, and a changed session is never deleted.
- Browser checks cover the password dialog, network recovery, refresh/deep-link recovery for pending deletion and the actual signup/verification routes with controlled providers.
- Live disposable-account validation passed against the deployed rules and real Firebase Auth: a wrong password preserved the profile; the shared cleanup removed the profile, owned photo, post, sent notification and follow edge; Firebase Auth deletion succeeded; the old token could not recreate the profile; the deleted email registered again with a new UID. A second test account was preserved, then removed separately. HTTP transport was used for the live Firestore check because this workspace blocks the Node SDK's streaming transport; emulator checks exercise the shared cleanup with the actual SDK, and browser checks exercise image encoding and deletion UI.
- Later verification-policy/Storage rules deployment remains a separate coordinated rollout. Firebase Auth decides email uniqueness; orphan Firestore profiles cannot reserve an email.
