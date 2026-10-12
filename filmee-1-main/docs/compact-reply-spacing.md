# Compact reply spacing

Review and dialog replies share ConversationThreadList. Each reply now puts the
display name, handle and existing date/year together when they fit, with natural
wrapping for long identities. The avatar is 36px, the text begins 4px below the
header, and the Reply/like row aligns with the text without extra top spacing.
Buttons retain 44px touch targets. Thread connectors and expansion controls track
the narrower avatar column; nested replies keep the same reading width.

Date formatting, user photos, verification policy and mutation behavior are
unchanged. The captured screenshot uses an isolated local fixture and simulated
actions; live conversation checks separately exercise two sessions.

![Compact reply with date/year retained](screenshots/collection-reply-fixes/compact-reply-dark-393.png)
