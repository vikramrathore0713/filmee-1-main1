# Advance tracking independent of delayed schedules

GitHub's configured hourly workflow had an 8.5-hour gap on 12 October 2026.
Healthy Firestore reads therefore continued serving an older report. A second
issue allowed an older detailed article to replace a newer live tracker: tracker
pages have an explicit live `DAYS` clock rather than `article:modified_time`.

Active advance catalogue and detail reads now consult the shared verified source
cache, which deduplicates requests and caches successful reads for five minutes.
An open, visible advance page rechecks the API every five minutes, with foreground,
online and cancellation recovery. Released collection pages keep their stored
path. When recovery fails, stored observations older than 60 minutes are marked
delayed; verified figures are retained rather than replaced with guesses.

The tracker headline is independently verified and stored as `advanceHeadline`.
Its live date, year, overall scope and clock must agree, its timestamp must not
be in the future, and its totals must agree with its published date and language
rows. Catalogue compaction, persistent ingestion, API responses and the optional
browser cache preserve that observation independently of detailed reports.

The newest published observation supplies the all-date hero and catalogue totals.
A newer detailed report wins when it catches up. When the tracker is ahead,
older tables keep their own timestamp and the page explains the difference.
Specific show dates use their own detailed reports. Unpublished current language
tickets, shows, coverage and blocked-seat exclusions are shown as unavailable.
Neither old tables nor browser receipt times acquire a newer source timestamp.
Advance timestamps explicitly use Asia/Kolkata and show IST.

Live verification captured 22.0532969 cr overall and 20.9140088 cr Tamil at
18:00 IST. The detailed article subsequently published 22.05 cr at 18:01 IST.
These are verification observations, not hardcoded production values.

The existing hourly GitHub cron remains configured as a background import.
Its execution is best effort; active viewers' refreshes no longer depend on it.
No dedicated Cloud Scheduler job was created: this workspace has no Firebase
or Google Cloud deployment login. Firebase Blaze alone does not authenticate
this workspace or change the existing GitHub scheduler.
