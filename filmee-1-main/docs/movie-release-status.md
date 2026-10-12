# Upcoming movie actions and conflicting release metadata

The Exorcist: Martyrs (TMDB 1297467) showed released actions because its movie
detail response reported `2026-03-11`. On 12 October 2026, the same response
still said `Post Production`; its search result reported `2027-03-10`, and
11 of its 12 regional theatrical dates were in March 2027. The Ukrainian
regional entry alone reported March 2026. MovieDetails previously used only
the top-level date to show Interested/Lock prediction and disable Watched/Review.

`resolveMovieRelease` now treats Rumored, Planned, In Production and Post
Production movies as upcoming. For a pre-release movie with a missing, invalid
or past primary date, it uses the earliest valid future public release from
the appended regional metadata. Premieres are excluded. If there is no reliable
future public date, the date remains unknown. A normal future primary date
is preserved. Released movies keep their valid primary date even when another
region has a later release; ongoing TV production continues to use first-air date.

MovieDetails uses the resolved date for its year, BookMyShow lookup, saved
interest and prediction metadata, so Martyrs displays 2027 and saves March 10.
Explicitly undated upcoming interests persist `releasePending` and remain visible
in the profile as Release date TBA, after dated interests. Dated interests still
expire on their release day; legacy undated records without the explicit marker
remain hidden. No existing account data is rewritten.

## Live audit

The read-only audit captured in [movie-release-audit.json](movie-release-audit.json)
checked 154 distinct titles successfully: the reported movie, the first five
popularity-sorted pages of six-month upcoming discovery in the app's seven
languages, and the first two worldwide popular and weekly-trending pages.
Martyrs was the only sampled film with a pre-release production status whose
detail date would previously enable released actions. This is a bounded sample,
not a claim that every TMDB title is free of conflicting metadata.

## Validation

Regression coverage uses a captured subset of Martyrs' public release metadata
and verifies all four actions, corrected interest metadata, prediction date,
both themes on a 393px screen, disabled opacity, and no horizontal overflow.
Additional cases cover missing/invalid dates, all pre-release statuses, release
day boundaries, premieres, future regional rereleases of released movies,
ongoing TV production and profile visibility for undated upcoming interests.
Browser tests replace account operations and make no real social writes.
