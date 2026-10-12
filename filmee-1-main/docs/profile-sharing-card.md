# Profile links and image sharing

The three-dot menu and Edit Profile now copy the saved username URL on
`https://filmeeweb.com/profile/<username>`. Existing `/user/<id>` routes continue
to resolve accounts, and internal navigation retains its account-ID behavior.
Unsaved username edits never enter a copied link or share card.

Copying also opens one shared profile-card dialog. Edit Profile's Share on X and
Profile card buttons open the same dialog. Its Share image action supplies the
prepared PNG and canonical URL to the device's native share sheet, matching review
sharing. Selecting the X app can therefore receive both the image and link.
Share link on X remains a separate web-intent action. Download image uses the
native sheet on Apple mobile devices for Save Image, and a PNG download otherwise.
Browsers that cannot share files download the card instead. Cancellation keeps
the prepared card available. No social post is submitted by this implementation.

The portrait card uses current saved identity, avatar, badge, bio, displayed post,
watched and follower counts, plus the first two films from the existing interest
rail. Unknown counts are not invented. Failed artwork loads use placeholders.
The PNG is ready before the sharing tap to preserve iOS user activation.

Vercel now routes supported social crawlers at username and legacy account-ID
URLs to server-rendered public metadata. `og:image` and `twitter:image` point to
a 1200 × 630 PNG, with `summary_large_image`. Ordinary browser routes still use
the app shell. Public Firestore reads select only presentation fields, preserve
the existing post and watched counting behavior, and resolve Spark avatar bytes
from the same public media documents as `/api/media`. Follow graph reads remain
signed-in-only: the crawler card omits that count. No Firebase rules or data writes
are required. Suspended, deleted and unconfigured profiles do not receive fabricated
cards. Images, requests, rows and in-memory caches are bounded. The PNG renderer
uses bundled, licensed static Manrope fonts and one server-only dependency.

Validation: 75 focused unit/API/source checks across 11 files and 46 desktop/mobile
Chromium cases passed. Two image-sharing cases were repeated after the bundled font
change. Web and server TypeScript checks and the production/PWA build contract
passed. Browser screenshots and downloaded PNGs were inspected. A read-only live
Firebase check resolved `iamharryghai`, its saved photo, 40 posts and 34 watched
films and generated a real server PNG. Actual iPhone Safari/PWA and X-app handoff
remain manual checks; Chromium tests capture the real PNG and URL sent to a stub
native share API. Link-only previews still depend on crawler access and platform
cache refresh.

Work started from latest main `616af13e7206a73d5f45d23339a46bdb944149b2` on
`preview/profile-sharing-card`. The user subsequently authorized publishing this
change to main without another preview approval.
