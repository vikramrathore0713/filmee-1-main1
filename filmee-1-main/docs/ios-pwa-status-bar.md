The iPhone report shows top controls blurred/cut off throughout the installed
Home Screen app, while the same pages are clear in Safari. The previous dark
configuration selected `black-translucent` both in HTML and after React theme
resolution. That requests an edge-to-edge, translucent native status bar and is
a plausible point of interaction with the iOS rendering change. The exact OS
version/regression has not been reproduced on a physical iPhone.

This preview requests an opaque `black` native status bar in dark mode and keeps
opaque `default` in light mode. The HTML bootstrap resolves the saved preference
before hydration, and ThemeProvider preserves the same policy after login or a
theme change. This avoids re-enabling translucent status-bar overlap after the
first paint. iOS owns the reserved status-bar space; no device-specific pixel
offset, global header padding, viewport-fit, keyboard, scroll-lock, standalone
launch routing, authentication, or service-worker update behavior is changed.
Safari's normal browser UI ignores the Apple standalone status-bar style.

Automated coverage checks the real HTML bootstrap before React starts, saved
light/dark preferences across reload, runtime theme changes, and the existing
safe-area/keyboard composer and navigation regressions. Browser emulation and
Linux WebKit cannot reproduce the native iPhone status-bar compositor. Physical
Home Screen verification is required before claiming the blur is fixed. Check
Home, Create/Review, theme switching, scrolling, keyboard open/dismiss, resume,
and portrait/landscape on the affected phone. Main remains unchanged until this
preview is approved.
