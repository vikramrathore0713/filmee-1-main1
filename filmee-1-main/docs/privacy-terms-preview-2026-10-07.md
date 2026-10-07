# Privacy and Terms footer preview — October 7, 2026

Branch: `preview/privacy-terms`, created from latest main
`bf34a7928c1b04b746afbc40f60cf4d192adfea7`. Main merged the approved review Back
frame fix; this preview leaves those interactions intact.

## Changes

- Small Privacy Policy and Terms of Service buttons at the bottom of the landing
  and sign-in screens, beside the existing quiet movie-data attribution.
  Both have 44px tap targets, keyboard focus styles and scrollable dialogs.
- Updated existing PrivacyModal and TermsModal, so Welcome also uses the same
  documents. Dialogs have persistent headers/close buttons and a Done action.
- Contact is `teamfilmee@gmail.com` in both documents. Updated date is
  October 7, 2026. Neither document includes advertising references.
- Privacy copy reflects email-based accounts, public content, browser storage,
  Google Firebase authentication/database/storage/analytics, Vercel hosting,
  TMDB, deletion controls and applicable rights. The reference's phone/OTP,
  30-day grace period and indefinite deleted-content retention were not copied;
  the current implementation does not support those claims.
- Terms cover eligibility, accounts, copyright and anti-piracy, conduct,
  user content, moderation, availability, changes and Canadian governing law,
  preserving applicable Indian laws and mandatory local protections. Privacy
  rights and copyright wording also cover Canada and India, reflecting Filmee's
  Canadian base and international users.
  No unrelated company name or assumed Delhi-only jurisdiction is included.
- Landing layout fills spare viewport space above the footer. Desktop sign-in
  and landing reserve room for the footer without overlap or added overflow.

## Verification

- 10 existing landing/standalone sign-in layout browser checks passed across
  desktop/mobile Chromium projects, including 375x667, 390x844 and 430x932.
- 12 scripted interaction checks passed: both documents opened, scrolled to
  contact and closed across landing/sign-in at 375x667, 390x844 and 1440x900.
  Privacy dismissed with Escape; Terms dismissed with Done. Sign-in input was
  preserved. Contact mail links and absence of obsolete/reference-brand and
  advertising copy were verified. Screenshots were inspected.
- TypeScript passed.
- Production build and PWA build contract passed: entry JavaScript 103.8 KB gzip,
  68 JavaScript chunks checked.
- `git diff --check` passed.

Browser checks ran locally. Physical devices were not used for this follow-up.
The preview requires approval before merging to main.

## Canada and India clarification

An additional commit on this same unmerged branch identifies Filmee as Canadian.
Both documents cover users in Canada, India and other countries. Privacy rights
include applicable Canadian federal/provincial and Indian data protection law;
copyright wording addresses both countries. Canadian governing law is paired
with protection for applicable Indian laws and mandatory rights and local
remedies wherever users live. No exclusive province or city is assumed.

The 12 dialog interaction checks were repeated for the updated content, including
assertions for Canadian and Indian privacy/law wording. TypeScript and the
production/PWA build were repeated successfully. The earlier layout checks
remain applicable; this follow-up changes policy text only.
