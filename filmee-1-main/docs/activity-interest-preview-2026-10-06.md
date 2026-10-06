# Activity sync and movie-interest preview — 2026-10-06

Continues `preview/fix-undo-repost-profile` from `157223861d8265d3320f17bc03e3e872ee0ded70`, preserving its earlier fixes. Latest main was reviewed at `ce67b09693844da1f12814aa9a1b3e2b5e82c621` (the approved mobile UX and frontend hardening merge).

## Behavior

- Profile Activity receives the user's reviews and review/dialog reposts through its existing subscriptions. Deleting an own review from actual Home removes its Activity original and repost copies; failed deletion restores the post and permits retry.
- Successful Repost/Undo updates visible, pending, retained and paginated Home rows. Undo removes only the current viewer's repost copies, preserving originals and other reposters. Old page responses cannot restore an undone wrapper; later reposts and authoritative engagement updates remain valid.
- Dialog Activity resolves missing original posts and discards obsolete asynchronous hydration, matching the review path.
- A confirmed movie-interest add pops a small lavender cinema ticket from the existing interest control, flies to the visible Profile icon, shrinks and disappears. It matches the existing button palette and does not capture input. Reduced motion uses a stationary fade. Failures, removal, stale confirmations, hidden routes and absent targets produce no flight; scrolling/resizing cancels it.

No authentication, stored-data format, Firestore rules/indexes, backend/API or PWA caching change is included. Existing profile result limits and historical ownership-query gaps are documented in [the Activity audit](undo-repost-audit-2026-10-06.md).

## Validation

| Check | Result |
| --- | --- |
| Final complete client suite | **791 tests passed in 105 files**, `npm test -- --maxWorkers=2` |
| Functions | **15 tests passed** |
| Chromium browser checks | **36 distinct checks passed**: 18 mobile Activity/deletion, 8 desktop Activity/deletion, and 10 desktop/mobile interest checks |
| iPhone WebKit checks | **38 distinct checks passed** across the combined run and focused rechecks: Activity/repost/delete, paginated Undo, interest animation, profile layout/totals, feed paging/recovery and library actions |
| TypeScript | Passed |
| Production/PWA build and budget | Passed; entry **91.7 KB gzip** |
| Whitespace | `git diff --check` passed |

Browser tests use real Home/Profile/movie-detail/navigation components with synthetic data and blocked external requests. No real accounts/posts/interests are modified. The WebKit test browser and missing libraries were obtained into the workspace cache; its launch and rendering were verified. This is iPhone browser emulation, not a physical-device installed-PWA check.

Validation exposed test-harness timing assumptions. The gesture boundary regression now advances timers deterministically and disposes its animation before restoring real timers. Browser fixtures wait for retained route and scroll/menu readiness. Ticket checks retain origin/destination, pop/shrink, style, cleanup and navigation assertions while requiring only the frames needed to verify the behavior; WebKit avoids a synchronous screenshot during the short flight. The initial combined WebKit run had 32 passes and 4 failures; those four cases passed focused rechecks, and two additional paginated Undo cases passed. The final complete client run is all green.

## Preview checks

1. Repost another user's review/dialog from Home, then return to Profile Activity without refreshing.
2. Undo from Home, Activity or details and return between Home/Profile. The viewer's repost copy disappears; own originals and other users' copies remain.
3. Delete an own review from Home; its Activity entries disappear. Repeat after loading older feed pages.
4. Mark an upcoming movie interested. Watch the ticket fly into Profile. Remove interest: no ticket. With reduced motion, the ticket fades in place.

This remains an unmerged preview pending user approval.
