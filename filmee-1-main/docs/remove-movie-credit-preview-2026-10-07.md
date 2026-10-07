# Remove movie-data credit line — October 7, 2026

Branch: `preview/remove-movie-credit`, created from latest main
`690d0144802e13d15469eae55311694d54017760`, which merged the approved privacy and
terms footer with the Canada/India clarification.

The web credit component is replaced by PublicEntryFooter. Landing and sign-in
retain only their Privacy Policy and Terms of Service controls. Signup and
password-reset no longer render the former credit-only footer. Footer layout
selectors and existing placement/layout tests follow the new component name.
The equivalent endorsement notice is also removed from the native profile
screen, together with its unused text style. Native logo/link and movie-data
services remain unchanged. The existing policy documents remain unchanged.

Verification:
- 9 existing footer placement unit cases passed after updating obsolete credit
  expectations to the legal controls and their intended routes.
- 10 landing/standalone sign-in browser layout checks passed across desktop and
  mobile Chromium projects, including short phone viewports.
- 12 policy/terms interaction checks passed across landing/sign-in at 375x667,
  390x844 and 1440x900, verifying contact, dismissal, retained sign-in input,
  Canada/India wording and absence of the removed notice. Screenshots inspected.
- Web TypeScript, production build and PWA contract passed. Entry JavaScript is
  103.6 KB gzip; 68 JavaScript chunks checked.
- Native App.tsx TSX syntax check passed. Native dependencies were unavailable,
  so a full native build/typecheck and hardware runtime check were not run.
- Source scan found no remaining occurrence of the removed notice or old credit
  component identifiers. `git diff --check` passed.

Publish through vikramrathore0713. Main remains unchanged until preview approval.
