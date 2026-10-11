# FILMEE content moderation and photo saving

The existing `@teamfilmee` Firebase UID is the content moderator. Both client
affordances and Firestore rules use its fixed UID, not editable usernames or
`isAdmin` fields. This grants deletion of Dialogs/reviews and changes to the
`isSuspended` boolean on other accounts. It does not grant profile editing,
verification assignment, analytics access, or deletion of other user data.

In the app, open a post’s **More options → Delete** on Home or its author’s
profile Activity tab. Confirmation deletes the original record and its repost
records, including old posts containing image/video attachments. Author Activity
uses complete live author queries, so the deleted original disappears there too.
The moderator’s retained Home cache is cleared for that post. No existing posts
are deleted as part of installing this feature.

To suspend or restore an account, open its profile’s **More profile actions**
menu. Suspension blocks authenticated database writes immediately, including
self-restoration; the signed-in app also watches its account status. Public posts
remain readable until separately deleted. Freshly reauthenticated self-deletion
continues to work for suspended users. The moderator cannot suspend itself.

## Verification and rollout

Run `npm run test:moderation-rules` with Java and the Firestore emulator. It uses
only `demo-filmee` on localhost and verifies authorization, forbidden role/profile
changes, suspension/restoration, attached and legacy post removal, live Activity
updates, and account-deletion rights. Never point this script at production.

After approval of the preview and with a Firebase account authorized for the
project, run `npm run deploy:moderation`. It runs the rules checks before deploying
the current `firestore.rules`. A website deployment alone does **not** deploy
Firestore permissions. Until these rules are deployed, existing production rules
will reject moderator actions against another account. Do not compensate by
weakening client authorization or writing an `isAdmin` flag.

## Profile photo performance

Photo saving still awaits the compressed media write and the profile document
write. Historical avatar copies now synchronize in the background for this flow,
with at most eight concurrent writes. Jobs are serialized per profile, obsolete
queued crops are skipped, and jobs stop if the authenticated account changes.
Other profile-update callers retain their awaited synchronization behavior.

The profile immediately displays the acknowledged crop using a temporary object
URL while the hosted image loads. That URL never enters Firebase or persistent
user data and is revoked after load, replacement, navigation, or unmount. Photo
changes no longer refetch the whole profile or restart unrelated subscriptions.
This removes application-level waits without changing the Spark plan or storage
provider. It does not establish a measured production-network latency guarantee.
