# Review export artwork recovery

## Evidence and scope

The reported Honor Android phone is on Jio in India. The same review exports with images on other accounts/devices. That supports a delivery/device-specific issue, but does not establish a Jio block or an account defect. No request trace from the physical phone was available.

The previous renderer fetched TMDB images directly from the phone with a seven-second network timeout. Fetch/CORS/size/decode errors returned null, and the renderer still exported a successful PNG with placeholders. Repeating the flow in an installed PWA used the same loader; its artwork fetches have an empty request destination and do not use the worker’s image-element-only TMDB cache. Movie/image metadata failures could also remain cached for the document. Saving generated the image again instead of using the completed preview, introducing another round of requests and losing transient native-share activation on some browsers.

A mobile Chromium regression reproduced the missing-poster/backdrop PNG on unchanged main by blocking the external image domain. The same regression recovers both images with this fix. This proves the failure class, not the exact cause on the reported handset. Historical failures were swallowed without aggregate telemetry, so the number of other affected users cannot be reconstructed. The vulnerable loader was shared by all users, not gated by account identity.

## Delivery and export behavior

Reuse the existing `/api/tmdb` function for a public, cached `image`/`size` read. The server fetches only fixed-host TMDB artwork filenames at w780/w1280, with no account/session or API-key requirement for those public images. It rejects arbitrary URLs, paths, duplicate/ambiguous parameters, unsupported sizes, redirects, active content, mismatched image signatures and payloads over 8 MiB, including streamed bodies without Content-Length. Failed responses are not cached. JSON catalogue requests and existing refresh jobs are unchanged. No new third-party service or scraping job is added.

Canvas artwork prefers this Filmee-domain route and can fall back to the public CDN if the image route is unavailable. Canonical image sizes bound phone decoding work; fetch, response bytes and decoding all have limits. Existing inline avatars/uploads use their existing paths and are never sent through the TMDB image route.

Known movie artwork that cannot be recovered now produces a retryable error instead of a deceptively successful incomplete download. A failed metadata lookup is evicted and retried rather than stored as a successful empty result. Films genuinely lacking artwork keep their existing placeholder behavior; optional avatar failure is still tolerated.

The share sheet disables image actions until the selected preview is ready, then shares/saves that exact Blob. Reuse `sharePreparedImage` and its existing browser fallbacks; a plain download is reported as saved. Format/review changes invalidate the old Blob. Link copying remains available during artwork outages. No login requirement is added.

No card-layout changes: portrait/square/landscape retain their 15% header-only backdrop, neutral base, and full-width divider. Story retains its backdrop-free design while its poster benefits from recovery.

## Diagnostics and validation

`window.__filmeeArtworkDiagnostics.read()` exports the document’s last 100 artwork results: route category, success/failure class, timestamp, and optional HTTP status. No image URL, username, UID, review content, credentials or request payload is recorded; nothing is uploaded or persisted. `clear()` clears the in-memory trace. This can distinguish a recovered Filmee request, an external CDN failure, and decode/timeout failures when inspecting the affected phone.

Regression coverage exercises blocked CDN delivery, browser and simulated installed-PWA modes, failed-source retry, preview/download byte equality, native-share activation, Story poster recovery, optional-avatar fallback, metadata retry, bounded decode timeout, diagnostic privacy, and endpoint validation. Chromium mobile emulation and mobile WebKit do not substitute for a physical Honor/Jio confirmation after updating the app.

Validation: 49 focused unit tests passed, TypeScript passed, and the production build/PWA budget passed (113.7 KB gzip entry, 81 chunks). The desktop Chromium/mobile WebKit export suite covered 38 cases; the two reference-download cases initially exposed an unmocked metadata outage in the no-artwork fixture. After explicitly mocking a successful empty metadata response, all eight reference cases passed on rerun. The ten recovery cases also passed on mobile Chromium/mobile WebKit. Real Jailer 2 poster and backdrop bytes returned HTTP 200 through the new handler with the expected public cache policy, without credentials or a user session.
