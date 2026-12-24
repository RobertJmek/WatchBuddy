# ADR 0042 — Year recap

**Status:** accepted · migration 0031 + a new app build (`react-native-view-shot` is native) (1.35.0, PR #155)

## Context

Robert asked for what Spotify and YouTube do at the end of a year: one notification to
everyone, and a tap opens *their* year on WatchBuddy. What the others do (read December
2026): YouTube Recap tells it in up to 12 cards with a playful viewer type; Spotify gives
every story a share card and asks for a minimum of listening first; Letterboxd waits until
after 1 January so the year is whole; Wikipedia shows readers without enough data what
everyone read instead.

## Decision

- **A full-screen story**, `/recap?year=2026`, of at most ten cards, each there only if the
  year has something for it: cover, time watched, movies, shows, highest rated, genres,
  months and streak, popular on WatchBuddy, viewer type, summary.
- **Moving through it:** a card stays 7 s; tap right / left or swipe to move, hold to stop,
  pull down or × to close. No auto-advance with Reduce Motion or a screen reader, which
  gets each card as one sentence and next / previous as the adjustable gesture.
- **Always dark**, coloured by the viewer's own posters, like a title's cover.
- **Share** on every card sends that card as a picture with the wordmark and without the
  controls (`captureRef` → the system share sheet).
- **Counting:** the year runs 1 January to 31 December in the phone's time zone. A movie
  counts once however often it was watched; episodes count per watch, as in Statistics.
  "Popular" ranks titles by how many people watched them, needs two people, and never
  shows a count.
- **Nothing logged:** the story is the cover, what was popular, and an invitation to start.
- **The push** goes out in January at noon on the phone's clock (12:00–14:59, later hours
  only catch a missed run), once per user and year (`year_recaps`). "Your 2026 is ready" /
  "You logged 48 movies and 312 episodes. See your year." It keeps going all month, so
  whoever updates the app on the 9th gets it the next noon.
- **Only phones that can open it.** `push_tokens.yearly` is null until a build that has the
  recap registers and sets it to true; it is also that phone's switch (Notifications →
  Year recap).
- **A card on Profile, in January only:** the way back after the push is gone, and the only
  way in for people without notifications.

## Consequences

- Installed builds are unaffected: 0031 only adds. A build without the recap never sets
  `yearly`, so it is never sent a push it couldn't open.
- Backend before build: the new build reads `push_tokens.yearly`.
- Everything is computed when the story opens. If the year's watches ever make `popular`
  slow, store it once a day.
