# Live conversations and activity alerts

An open review or dialog previously loaded comments once. The sender appended its own successful reply locally; other accounts kept their initial list even when the separate notifications listener received the reply alert. This affected browsers and installed PWAs. Returning to a suspended iPhone app made the stale state especially noticeable.

Review and dialog details now subscribe to the complete comment query (`dialogId == postId`) and the original post document. Replies, edits, deletions and comment/post likes update without reopening the thread. The comment query needs no new composite index. Cached first paint remains available; an older one-shot read cannot replace a newer snapshot. Author badges load separately with bounded concurrency. Pending edits, deletes and likes preserve local intent while incorporating unrelated members' changes. Reposted dialogs use the original post ID for subscriptions, replies and counters. Failed deletions restore the latest suppressed comment snapshot, or leave the comment absent if another session already removed it.

The thread, notifications list and unread badge reconnect on foreground return, `pageshow` and network reconnection. Connections retry transient failures and reject callbacks from replaced subscriptions. Loaded replies remain usable if refreshing fails, with a retry action. Notification receipts apply only while the route and document are visible; the unread badge follows the authenticated account.

Post likes and their alerts commit atomically, with one notification reference across retries and captured sender details. Comment likes retain their atomic alert behavior. Concurrent reaction rules can reject a stale update before Firestore reports a version conflict; bounded recovery retries only if a fresh server read proves another reaction changed, preserving the original intent and other users' likes. Genuine permission failures remain failures.

New comment/count writes remain atomic. Their alerts reuse the post and parent already validated by that transaction, removing redundant post reads. Alerts for the post owner and replied-to author are deduplicated and dispatched together. Transient delivery failures retry the same deterministic notification IDs while the sender account remains current. Comment alerts deliberately follow the comment commit: current rules require the referenced comment to already exist. This client flow does not promise delivery after the sender process is terminated, and does not implement device push notifications. No Firebase rules, indexes or production data migration are required for this change.

## Verification

Unit regressions cover the exact three-level reply exchange, old reads completing late, replayed snapshots, concurrent likes, captured senders, deterministic alert IDs, bounded delivery/reconnection recovery, and account isolation. Browser regressions run two isolated accounts through the real review/dialog details, composer, like hooks and notifications UI with a controlled shared backend; they cover foreground delivery and missed updates on PWA resume. Firestore emulator checks use two real SDK clients against the checked-in Spark rules for live replies, counters and atomic alerts, and the comment rules harness verifies concurrent reaction recovery and forged-write rejection. The emulator and browser backend make no production account writes; their timings are not production latency measurements. A physical iPhone test remains part of preview review.

```sh
npm run test:conversation-rules
npm run test:comment-rules
npm run typecheck
npm run build:verify
npm run test:e2e -- tests/e2e/live-conversation.spec.ts tests/e2e/notification-receipts.spec.ts tests/e2e/conversation-safe-area.spec.ts
```
