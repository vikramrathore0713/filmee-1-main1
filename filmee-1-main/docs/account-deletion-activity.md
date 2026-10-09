# Account deletion and activity consistency

Account deletion removes the caller's comments with their parent counter in one transaction, then removes their UID from post/comment like arrays and post repost arrays. Transactions preserve other members' activity and retries cannot decrement a deleted reply twice. Posts owned by the caller are removed with dependent comments, reposts and notifications before the profile/Auth identity is removed.

New comments commit together with their count. Normal post likes use transactions, so an in-flight like cannot restore another actor's removed UID. Reading a thread repairs an older mismatched count in the background, guarded against concurrent atomic comment writes.

The notification list and unread badge observe sender profiles. They hide activity from a missing sender or a sender whose account deletion is pending, including older orphaned alert documents. Cleanup removes sent/received notifications; rules prevent late alerts to deleted recipients, deleted comments or posts undergoing deletion.

## Required Firebase release

The production project uses the Spark rules in `firestore.spark-deletion.rules` through `firebase.spark-deletion.json`. Release these rules before making the new deletion client available. A Vercel/GitHub deployment does **not** release Firebase rules. The changes allow only exact removal of the deleting caller's UID, or a one-comment counter decrement with proof that the caller's comment is deleted in the same commit. Private unrelated notifications remain inaccessible. No billing or Storage change is required.

Before any deletion writes, the client performs a server read of its own `account_deletions/{uid}/cleanupCapabilities/activity-v2` path. The new rules permit this read even though no document is stored. Old rules deny it; the client then stops with a retry message without changing any account data. This makes the preview safe to inspect against the existing Firebase project while the permissions release is pending. The probe cannot be written or read for another member.

With an authorized Firebase CLI identity for `filmee-1-61498837-5c8e4`:

```sh
npm run test:account-deletion-rules
firebase deploy --config firebase.spark-deletion.json --project filmee-1-61498837-5c8e4 --only firestore:rules
```

Alternatively, the project owner can publish the complete `firestore.spark-deletion.rules` file in Firebase Console → Firestore Database → Rules. `firestore.rules` contains the same cleanup guards for environments using the verification policy. Preserve the policy used by the target project.

The optional Cloud Functions cleanup path is updated too, for projects where it is deployed. The Spark application does not require a Cloud Function deployment or Blaze billing.

## Validation in this workspace

Unit coverage exercises comment/count atomicity, interrupted cleanup and retry, concurrent likes, more than 200 reacted posts, other-user data isolation, deleted sender visibility and unread badges. Browser checks cover notification read receipts, retained pages, sender deletion and the empty state.

The Firestore emulator download is blocked by the environment network policy (HTTP 403, `Domain forbidden`); rules integration checks must run in an environment with the emulator available. This workspace has no confirmed Firebase deployment identity. Rules have not been deployed to production from this preview.
