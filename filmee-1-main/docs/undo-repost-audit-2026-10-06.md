# Undo Repost profile activity audit

Baseline: latest `main`, `ce67b09693844da1f12814aa9a1b3e2b5e82c621`.
That commit merged the approved mobile UX/hardening preview. Its changes are
preserved. This fix uses a new branch, `preview/fix-undo-repost-profile`.

## Safe fixes completed

- Profile dialog activity previously loaded once. Undo from a detail dialog or
  another page could leave its old activity copy on a retained profile. Activity
  now listens to the same bounded UID and legacy username queries used by the
  existing fetch. It deduplicates their results, preserves ownership filtering,
  and unsubscribes when leaving Activity or disposing the profile.
- Profile review snapshots hydrate reposts asynchronously. An older snapshot
  could finish after a newer snapshot removed the repost, restoring the deleted
  activity copy. Only the latest active snapshot can publish data or errors.
- Dialog likes/reposts no longer trigger a whole-profile reload. Existing
  activity and aggregate subscriptions supply the updated state.
- Real touch testing also exposed clicks bubbling from a disabled Repost button
  into card navigation. The existing explicit-control check now guards the card
  click handler, so pending-action taps cannot accidentally open the post.
- The test animation-frame stub ignores callbacks after jsdom disposes its
  window, avoiding an observed modal scroll-restoration teardown exception.
  Application animation/scroll code is unchanged.

## Improvement

Undo removes the repost activity copy without a manual refresh, including Undo
inside detail views and from the feed while the profile remains mounted. Own
original posts remain in activity. Other users' originals and other reposters
remain intact. Late review reads cannot bring an undone copy back. Failed writes
continue to restore the existing repost control and offer retry.

The dialog listener uses two queries limited to 30 documents each, matching the
previous fetch scopes, with at most 30 merged activity results. It adds ongoing
bounded reads while Activity is mounted rather than repeatedly fetching the
whole profile after individual interactions.

## Validation

- Reproduced the stale dialog activity on an unchanged checkout of the baseline.
- Reproduced late review hydration restoring an undone repost before the fix.
- Regression coverage includes own/other authors, reviews/dialogs, original and
  wrapper entry points, legacy duplicate wrapper removal, other reposters,
  subscription disposal/failure, late hydration, failed Undo and retry.
- Browser fixtures use real profile/cards/detail views, retained route state and
  premium review navigation with synthetic posts and blocked external requests.
  They cover detail Undo/back, repeated feed/profile navigation, delayed requests,
  native rapid taps, a 320px viewport and standalone-mode simulation.
- Existing profile browser checks cover layout, activity batches, library state,
  guests, followers and mobile web/PWA profile totals.
- Final test counts and build results are recorded in the preview PR.

## Not touched

Repost transactions, document IDs, stored data, database/schema, Firebase rules,
authentication, backend/API contracts, notifications, visual layout, navigation
architecture and PWA caching are unchanged. No real user posts were created,
deleted or altered during testing. These browser checks do not substitute for
testing an installed PWA on a physical iPhone.

## Check the preview

1. Repost another user's review/dialog, open your profile Activity, and Undo from
   the activity copy. It should disappear without refreshing.
2. Repeat Undo inside the review/dialog detail view, then close/back. Repeat from
   Home after visiting your profile. Activity should stay current on return.
3. Repost your own post and Undo from the original or its repost copy. Only the
   repost copy should disappear; your original should remain.
4. Repost again and repeat quickly. A pending operation should accept one write;
   a failed operation should keep the repost available for retry.

This branch remains a preview until separately approved for merging into main.
