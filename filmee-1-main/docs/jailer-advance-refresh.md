# Advance refresh when GitHub schedules are late

The public API on 12 October 2026 at 09:06 UTC still returned a healthy Firestore
report imported at 03:42 UTC: 16.67 cr overall and 16.14 cr Tamil. Sacnilk's live
overall article returned 20.04 cr overall and 19.20 cr Tamil, with data as of
14:02 IST and publication updated at 14:20 IST. The active hourly workflow had
not received another scheduled run since 02:27 UTC. Successful storage reads
therefore kept old advance figures indefinitely without a delayed flag.

The existing production workflow was manually dispatched as
`vikramrathore0713` without changing main. Run `38227839289` succeeded and verified
fresh stored overall and three show-date reports at 09:07 UTC. These amounts are
observed verification evidence; no source snapshot or production constant changes.

Public catalogue and detail reads now check the advance report's import time.
After 90 minutes they consult the existing verified source fallback, which shares
in-flight requests and caches successful reads for five minutes. A current source
observation can refresh advance figures even when Firestore is healthy and GitHub
has delayed an hourly run. Released-film collection rows retain their stored path.
Older, partial or failed source observations preserve stored figures and mark the
overdue advance report delayed. Source observation timestamps remain distinct from
Filmee's fetch time; fetching an unchanged source never invents a new source time.

An open, visible advance page also rechecks the public API every five minutes.
Background tabs and retained hidden routes pause their periodic requests. Existing
foreground recovery and cancellation remain in place. This is periodic refresh,
not a continuous booking stream. The existing hourly cron remains configured.

The exact `preview/jailer-advance-refresh` workflow and OIDC claims are allowed for
preview verification, and its import destination is its matching Vercel preview.
No main commit or merge is required to investigate or verify this change.
