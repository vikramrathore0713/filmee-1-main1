# Collection fetch time

The released-film headline used the source page's timestamp under an ambiguous
Updated label. Drishyam's page metadata remained October 2 while its worldwide
and daily records were fetched October 12; a browser outside India could also
display that midnight timestamp as October 1.

Released collection cards now show Filmee fetched, using the import time of the
same all-language cumulative worldwide record used by the headline. Older records
without a valid import time fall back to the successful collection-fetch time.
A page read, newer daily report or advance import cannot supply this label's time.
Missing fetch times stay hidden; delayed recovery says Last fetched and preserves
the recorded time. This label describes retrieval, not source publication.

Data freshness retains the separate Source timestamp and explains the difference.
All displayed freshness times use Asia/Kolkata and an explicit IST suffix.
Advance cards continue showing their source observation under Updated or Last verified.
Amounts, daily rows, API behavior and stored timestamps are unchanged.

The browser screenshot below uses fixture amounts to verify the label and layout.
Live collections continue to come from the existing public API.

![Worldwide collection fetch label in IST](screenshots/collection-reply-fixes/collection-fetched-dark-393.png)
