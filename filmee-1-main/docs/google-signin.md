# Google signup and login

Both `/signup` and `/login` offer **Continue with Google** alongside the existing
forms. First-time Google members receive a generated available username, Google
name/photo, and a complete Filmee profile. They can edit these later. Returning
Google members keep their saved profile and return to their intended page.

## Existing password accounts

Existing members continue to use their Filmee username/email and password. The
Google flow checks the Google account's verified email against existing profiles
**before authenticating with Firebase**. A matching older profile without
`signupProvider: 'google'` sends the member back to password login. No provider
linking, account merging, or legacy profile backfill is performed.

This uses Google Identity Services followed by Firebase's
`GoogleAuthProvider.credential` / `signInWithCredential`. Firebase's direct
`signInWithPopup` can automatically link trusted Google emails to older accounts,
so it is unsuitable for Filmee's password-account policy. The profile marker is
immutable in both Firestore rule sets and can only be created by a Google token.

Failed email lookups stop before Firebase authentication. Failed profile writes
can be retried through the same Google button; the account UID is reused and a
transaction protects profiles created concurrently in another tab. Session
publication waits for profile loading and the existing verification checks.
Google tokens stay in memory and are never written to browser storage or logs.

The session resolver publishes the completed Google profile once. Google sign-in
does not publish it a second time: a concurrent compatibility lookup could make
that redundant publication fail after signup succeeded. Fresh lookups keep an
already verified session visible while still reading and applying current profile
status; new identities, email changes, and pending verification clear it first.

## Email permission recovery

Google consent is saved per Google account and OAuth client, independently of a
Filmee account. Google can return an access token even when email access was not
granted. The SDK adapter checks the granted email scope before requesting userinfo
or authenticating with Firebase. Profile name/photo access remains optional.

If email permission or the userinfo email is missing, the form explains that the
member should select **Continue with Google** again. That next click explicitly
requests consent and account selection, so the member can review and allow email
access. A cancelled retry keeps consent recovery enabled; a complete verified
identity restores the usual account-selection flow. No second popup opens
automatically, and the existing password-profile check still happens before
Firebase authentication.

An authenticated account with no email is reported separately from missing
Google permission, so it does not incorrectly ask members to change consent.

## Required Firebase account configuration

Under **Authentication → Settings → User account linking**, select **Link accounts
that use the same email**. Filmee requires Firebase's primary email and verified
email token claim for profile creation and its existing verification policy.
With **Create multiple accounts for each identity provider**, Firebase can leave
primary profile fields empty even when Google supplies an email and the Firebase
console shows that provider email. Treating the empty primary email as a Google
consent failure produces a misleading error after authentication has succeeded.

The Firebase setting does not replace Filmee's password-account check: the app
still checks the verified Google email against existing Filmee profiles before
submitting the Google credential to Firebase. Existing password members continue
to use their password login. Do not work around the setting by writing an
`emailVerified` profile field or skipping the Firebase token verification.

Reference: [Firebase's multiple-account behavior](https://support.google.com/firebase/answer/9134820).

## Console and release setup

1. Enable **Google** in Firebase Authentication's sign-in providers. Set the public
   project name to **Filmee**, choose a support email, and save.
   Under **Settings → User account linking**, select **Link accounts that use the
   same email**, as described above.
2. Add production and development hostnames to Firebase Authentication's
   **Settings → Authorized domains**.
3. In the same Google Cloud project, open **Google Auth Platform → Clients**
   (or **APIs & Services → Credentials**) and select the Web client shown in
   Firebase. Add each app origin, including its scheme and port, under
   **Authorized JavaScript origins**. For local Vite development this is normally
   `http://localhost:3000`; add `http://127.0.0.1:3000` if using that address.
   Production needs its actual HTTPS origin, including a separate `www` origin
   if used. Firebase authorized domains alone do not configure these origins.
4. Confirm the OAuth consent screen branding, audience, and publishing status
   permit the intended users. In testing mode, add your test Google accounts.
5. The app defaults to the public Web client ID supplied for this project:
   `189206881970-022g2vtoasciumctned84kv6vfd3a54b.apps.googleusercontent.com`.
   Other environments may override it with `VITE_GOOGLE_CLIENT_ID` at build time.
   **No Google client secret belongs in the frontend.**
6. Deploy the Firestore rules before releasing the frontend:
   `firebase deploy --only firestore:rules`. Use the appropriate project and
   deployment credentials. No existing user migration is required.
7. Build and release the frontend through the existing deployment workflow.

The Google library loads only on the authentication screens. If it is blocked or
still loading, the button offers retry guidance. Popup restrictions include a
suggestion to open Filmee in the browser; email/password remains available.

## Verification

Run the Google service/page/SDK tests, existing authentication regressions,
`npm run typecheck`, and `npm run build:verify`. Run the isolated Firestore check:

```sh
npx firebase emulators:exec --only firestore --project demo-filmee --config firebase.comment-tests.json "node scripts/check-google-signin-rules.mjs"
```

Before production release, use test accounts to verify actual Google consent and
session persistence on desktop, Android/iOS browsers, and an installed PWA. Test
a new Google member, a returning Google member, cancellation, popup blocking,
partial consent followed by a retry that reopens consent, and an existing password
member choosing Google with the same email. The controlled transport regressions
are in `tests/e2e/google-consent.spec.ts`. Confirm the
older member can still sign in with their original password after rejection.

References: [Google token popup](https://developers.google.com/identity/oauth2/web/guides/use-token-model),
[Firebase Google credentials](https://firebase.google.com/docs/auth/web/google-signin).
