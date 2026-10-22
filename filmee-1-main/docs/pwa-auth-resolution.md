# PWA authentication resolution

## Reproduced cause

Before this change, three regression cases failed against main:

- AuthProvider initialized `user` and `loading=false` from `cachedUser`. The feed could mount before Firebase restored its identity and the profile/verification check completed.
- The profile loader read persisted `FirebaseUser.emailVerified` without reloading a stale negative value. A required-verification account verified in another browser could still be sent to `/verify-email` on its returning PWA session. Legacy profiles without `requiresEmailVerification:true` did not take this route, explaining the account-specific behavior.
- A direct asynchronous profile read could finish after the active account changed and write the previous account into the cache. The secondary profile loader could also request another session lookup after a newer signup publication, producing another loading transition.

The screenshots show the navigation sequence, but do not establish whether that particular account is verified in Firebase. The controlled tests establish reproducible paths to the same symptoms without changing real accounts.

## Resolution

`cachedUser` is an optional profile hint, never initial routing authority. Protected and public member shells wait for the explicit restoring/resolving/ready decision. Active login/signup/reset forms remain mounted while their own requests run. VerifyEmail also waits before redirecting or rendering a verification decision.

For profiles requiring verification, a negative persisted Firebase flag is reloaded before redirecting. Verified accounts must also have matching `email_verified` token claims; a stale claim is refreshed. Network/claim failures produce a retryable unavailable state, never a fabricated unverified decision. Verification requirements and legacy-account compatibility are preserved. New signup publishes its newly written, explicitly unverified profile without waiting for optional display-name/email delivery requests.

Profile reads, verification requests, token refreshes and status callbacks are bound to the current Firebase account object and resolution sequence. Late results cannot update the session or cache. Identity switches immediately clear the previous resolved user. Token-observer reentry shares one in-flight resolver, while routine same-account token renewals preserve the settled feed. Server-confirmed suspension still revokes access and cannot be overwritten by pending work. Returning from an email link or reconnecting retries a previously unknown/unverified decision.

The existing secondary profile cache retains its compatibility behavior, with guards against old-account/old-profile reads. Login/register await the existing local-persistence setup; Firebase's available fallback still works when storage is restricted.

## Service worker and backend scope

The worker caches the app shell, allowlisted public TMDB/news requests and TMDB artwork. It does not cache Firebase Auth or Firestore transports. No service-worker cache expansion, rules change, backend job, scraper, API, BMS schedule or box-office refresh schedule is included.

Browser update activation and the installed-PWA manual Reload action wait while auth resolves, then become available again. Updates are not disabled. Existing protection for unsaved forms/composers remains in place.

## Diagnostics

The document keeps its most recent 200 sanitized auth events in memory. They include resolution phases, anonymous per-document account aliases, stale-result rejection, verification refreshes, suspension and fixed route destinations. They exclude emails, raw UIDs, passwords, tokens, full profiles and SDK errors, and are not uploaded or persisted.

For a reproducible session, append `?authDebug=1` to a Filmee URL to enable console events for that tab. `?authDebug=0` disables them. With browser developer tools or Safari remote inspection, export:

```js
window.__filmeeAuthDiagnostics.read()
```

Clear the in-memory trace with `window.__filmeeAuthDiagnostics.clear()`. The diagnostic output includes browser online/standalone/service-worker-control flags. Blocked session storage does not break auth or diagnostics.

## Verification

Unit coverage exercises delayed startup, genuine/unconfirmed verification, token-claim mismatch, reentrant token events, stable renewal, switching accounts, late profile reads, signup publication, suspension, deletion recovery, storage restrictions, retry/resume, diagnostic privacy and deferred app activation.

Browser regressions use the real App/AuthProvider/session service/VerifyEmail with controlled Firebase transport, and separately exercise existing signup/resend/signout/deletion UI flows. No production member account is created or modified. Safari-engine results are not a substitute for validating the affected account on a physical installed iPhone; the opt-in trace supports that follow-up if it recurs.

Validation results: 139 distinct focused unit tests passed, 26 Chromium/mobile WebKit browser checks passed, TypeScript and PWA production-build checks passed. The broad run passed 1,192 tests and failed seven; the identical six notification test failures and native-Node child-process EPERM failure reproduce on unchanged main (`829a87e`). Those unrelated baseline failures are not included in this fix. Two additional login regressions added after that broad run passed in the focused run.


## Browser updates and retained auth forms

Cached routes keep DOM nodes for Back navigation. Hidden login/signup/settings
inputs may contain old autofill or prefilled values; these must not hold a waiting
browser deployment forever. Automatic update checks now consider visible form
entries and observe route visibility changes. Real composer drafts, attached files
and pending writes remain protected even on retained screens. Installed PWA
updates remain manual.

If a form is filled while worker activation is pending, reload stays deferred.
When that screen becomes hidden and no protected draft/write remains, browser
activation resumes. Failed activation keeps the manual retry prompt.

After `npm run build:verify`, run `node scripts/check-browser-update.mjs` to install
and replace real workers against the isolated local production build. It checks
both desktop and mobile layouts, cached hidden auth fields, visible form
preservation, and activation after hiding a retained screen. It makes no Firebase
writes and does not sign into Google. A browser already running the older update
guard needs one manual **Update ready → Reload** to load this fix.
