# Trending carousel gesture architecture

## Diagnosis

The previous LiquidCarousel did not use CSS scroll snapping. It implemented a
second scrolling model in React: every pointer move set `dragOffset`, the active
index drove a CSS transform transition, and a 46px release threshold selected
the next card regardless of velocity. It read the current rendered transform
when another gesture interrupted that transition, rounded it to a physical
index, and rebased duplicated end cards after transitionend. These were several
independent owners of the same position. Autoplay resumed on pointer-up, including
when a partial drag was still settling.

Per-move renders rebuilt the film cards, metadata and perforations. Backdrops
were mounted/unmounted according to active/neighbor state. Global poster press
feedback also scaled the entire slide to 0.97, changing its hit surface while
the finger remained down. Background loading could replace the whole viewport
with a skeleton and discard its position. Image/fallback swaps could replace the
initial image target of a native gesture.

The app navigation-swipe owner already excludes `[data-navigation-swipe-ignore]`;
that exclusion is retained. Home's surrounding vertical document/feed scrolling
does not need another horizontal gesture implementation.

## Implementation

- `components/LiquidCarousel.tsx` removes the custom gesture refs, move state,
  fixed release threshold, CSS transform transition, duplicate cards, loop resets
  and 250ms click-suppression timer. Cards and artwork stay mounted with stable
  movie keys. Existing movies remain displayed during a background refresh.
- `hooks/useTrendingCarousel.ts` uses Embla 8.6 as the only drag, momentum, snap,
  keyboard and wrap engine. React observes settled selections for accessibility;
  that state never drives a transform or a DOM scroll command. Autoplay uses
  the same engine and stops for the remainder of the mounted carousel after
  user interaction. Visibility/in-view changes and reinitialization cannot
  override that policy. Reduced motion disables autoplay and makes keyboard
  paging immediate.
- `src/styles/trending-carousel.css` keeps `pan-y pinch-zoom` for native vertical
  scrolling and zoom while the engine owns horizontal gestures. Loop transforms
  cannot inherit a CSS transition. Press brightness remains; slide scaling is
  removed. Poster children do not receive pointer hits, so swapping images cannot
  replace the stable poster frame under a finger. Existing sizes, typography,
  colors, scores, interest counts, perforations and navigation are retained.
- `package.json` / `package-lock.json` add the carousel and autoplay packages.
  Unit tests, browser gesture helpers and the existing Home fixtures cover the
  resulting behavior.

## Verification

The initial Chromium mobile trace recorded 32 React commits during 32 real touch
moves at a 393x852 viewport. The controlled regression now records **zero React
commits and zero geometry reads during 32 continuous touch moves**, in both
Chromium and WebKit. It instruments bounding-rectangle and offset-property
reads. Artwork failures are tested separately from this controlled measurement.

49 focused unit tests passed. All 54 applicable selected browser cases passed
across desktop Chromium, mobile Chromium and mobile WebKit; three native-touch
cases are explicitly skipped where their input backend is unavailable. The last
source changes also passed 12 focused checks across all three projects.
Coverage includes slow partial drags, reverse direction inside a gesture,
seamless wrapping, 16 rapid interrupted/alternating swipes, tap suppression,
native Chromium vertical feed scrolling, the actual Home navigation-swipe owner,
image removal while touching its poster frame, refresh position retention,
autoplay after manual selection, reduced motion and both themes at 320/393/1440px.

TypeScript, production build, PWA/build-budget and diff checks pass. The entry
bundle remains 110.2KB gzip. The lazy Home bundle is 32,495 bytes gzip versus
24,758 bytes in the prior baseline: about 7.6KB extra for the shared engine and
policy, while removing the per-move React work.

Chromium gestures use actual browser touch input through CDP. WebKit 26.5 runs
on Linux with iPhone emulation and synthetic touch-list events; standalone-flag
cases exercise that application branch. **These are not real iOS Safari or an
installed iOS PWA. Physical iPhone access was unavailable.** This verifies the
architecture and regression behavior, but does not certify device frame rate or
native iOS gesture arbitration. The implementation targets 60FPS via animation
frames and compositor transforms; actual 60/120Hz performance requires device
measurement.

## Remaining physical-device qualification

Run on a supported iPhone in Safari and again after Add to Home Screen, with a
long scrollable Home feed. Check fast repeated left/right swipes, slow drags,
short drags, reversal while touching, regrabbing during momentum, first/last
wrapping, vertical drags over the strip, diagonal intent, pinch zoom, artwork
failure, background/foreground and orientation changes. Verify swipes never
navigate, taps still open the correct title, and autoplay never resumes after
manual input. Repeat with Reduce Motion enabled. Record Safari Web Inspector
frame/timeline measurements on the device before claiming a sustained 60FPS.
