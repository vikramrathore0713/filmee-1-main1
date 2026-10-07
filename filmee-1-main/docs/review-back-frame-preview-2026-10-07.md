# Review Back frame handoff — 2026-10-07

Preview branch: `preview/review-back-frame`, from latest main
`641abe183351f9f868563024b4b0e170ba7ccde0`. That main commit merged the approved
immediate review opening/cache/motion pass. Main is unchanged by this follow-up.

## Diagnosis before implementation

The recording was not attached in this session. Diagnosis used frame samples
and local scroll/lifecycle traces of the real Home/router on unmodified main,
with controlled account/feed providers, desktop and mobile Chromium.

- Home and feed nodes stayed mounted, with the same images and card heights.
  Document height and saved scroll position stayed constant through Back.
  Feed subscriptions did not restart; no feed refetch was caused by Back.
- Ordinary Back entered a separate `closing` phase, reversing the forward
  transition for 200 ms. At its end, a sampled frame still had the review at
  `translateX(14px)` / opacity `0.94`, with no running animation. React removed
  the review layer in a subsequent commit. This exposes a shifted/translucent
  intermediate review frame followed by an abrupt reveal of the stable feed.
- Focus restoration was scheduled in a later animation-frame callback; traces
  showed that callback running while the outgoing background was still inert.
- Document unlock always issued a scroll write, even when the retained feed
  already had exactly the saved offset. No actual scroll jump was reproduced
  in this Chromium baseline, so that redundant write is not presented as proof
  of an iPhone/Safari scroll bug.

## Narrow fix

Ordinary app Back, browser POP and Escape remove the review layer in the same
React commit that returns to the retained background. No reversed transition,
fade, loading state, artificial delay or second outgoing render is introduced.
Focus returns with `preventScroll` in a layout effect after background inertness
is removed and before paint. Review unlock skips its scroll command when the
document is already at the saved position.

Forward navigation retains its 14 px / 200 ms compositor transition. Finger-led
swipe Back retains its existing tracking and release settle; cancellation,
rapid navigation and history safeguards remain. Ordinary dialogs retain their
existing unlock behavior. Existing protection against late native browser
cleanup remains, and no correction runs in the normal Back path verified here.

## Validation

The new first-visible-frame regression fails on an isolated checkout of the
unmodified main in both desktop/mobile Chromium: an outgoing `closing` frame
is present. It passes on this preview for app Back, browser Back and Escape.
Every exposed frame matches the saved Home/feed DOM identity, card/image/header/
navigation geometry, image sources, document height and exact scroll position.
It also asserts zero scroll writes and no new database reads caused by Back.
Expanded review text survives repeated returns.

- Affected unit tests: 43 passed across five files (modal locks, route scroll
  restoration, review return and review detail).
- Home and review navigation browser suites: 72 passed, 18 platform-specific
  skips across desktop/mobile Chromium. Both final first-frame regressions
  also passed after adding header/navigation/document-height assertions.
- Additional frame audits of interrupted opening/rapid Back: no closing frame,
  no scroll write and stable exposed card geometry in desktop/mobile Chromium.
- TypeScript and production build/PWA contract passed. Entry JavaScript is
  98.8 KB gzip; 68 JavaScript chunks checked. `git diff --check` passed.

Physical iPhone/Android, Safari/WebKit and the missing recording have not been
verified. The browser evidence identifies and fixes the reproducible outgoing
frame handoff; matching a particular device recording requires that recording
and device validation. Test long expanded reviews, slow/stalled replies,
repeated app/browser Back, interrupted opening, cancelled/interior swipe Back
and browser toolbar/keyboard changes on hardware before production approval.
