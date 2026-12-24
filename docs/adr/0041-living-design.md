# ADR 0041 — Living design: glass, capsules, colour from the art

**Status:** accepted · app only, no backend change (1.35.0, PR #154) · amends ADR 0032 (button
corners), ADR 0033/0032's "no animation on tab content", ADR 0023 (the tab bar)

## Context

A UI review found the app correct but static: Diary days ran into each other, the
next episode was only reachable from the Sunday push, a title's name sat on a
photograph, and nothing moved between states. Robert approved an interactive
prototype and asked that no existing gesture, animation or haptic change.

## Decision

- **Glass only for controls that float over content**: the tab bar and the Diary's
  day strip (`components/glass.tsx`). Real Liquid Glass where iOS 26 has it, a
  plain surface elsewhere. It is tinted, because clear glass over a bright poster
  leaves labels unreadable.
- **One lens** marks what is selected (tab bar, segmented control, day strip). It
  stretches while it travels (`lib/lens.ts`). The tab bar's is drawn from the
  pager's scroll position on the UI thread, so it follows the finger.
- **The tab bar floats.** Everything that scrolls in a tab pads its end by
  `useTabBarSpace()`.
- **Ambient colour**: the front poster, blurred, behind the top of each page. Its
  veil (80 % dark, 85 % light) is what keeps text at 4.5:1 over any art.
- **Buttons and fields are capsules**, cards 24–28pt, posters 14pt. Rows that belong
  together sit in one card (`components/group.tsx`); what comes up over a page is a
  `Sheet`, whose dimmed area is a sibling of the card, so a screen reader reaches
  inside it. No uppercase labels.
- **Diary**: one card per day; a show whose seasons were logged on one day is a
  stack that opens in place.
- **Up next** sits on top of the Library, shared with Your week and the title page
  (`useEpisodeLog`). Cards keep their place after a log; the server's order would
  pull the logged one out from under the finger.
- **Title page**: the still fades into the page, with the poster, the name, the
  length and each score in its own chip on it. (The whole poster with plain text
  below was tried first; Robert found the scores and seasons no longer stood out.)
  Then one row: log the next episode (or the movie) and the status, which opens
  into a menu in place. Tapping the current status no longer removes the title;
  Remove from library is its own row. The rating card's number grows with the score.
- **Progress** ("46 of 62") on Up next, the title, each season and the season page,
  Specials left out. It is counted from tables every build already reads.
- **Season page**: Log on each episode, − ✓ + once watched, and a pinned button that
  logs what is left (everything aired, when none or all of it is watched).
- **Reviews**: the score large, like and reply as buttons. A thread names its title.
  Holding a review or a reply opens the title's hold menu (`CardHold`, ADR 0033) with
  Reply first (a list opens the thread ready to type), then Edit, Copy, Likes, Delete,
  Report and Block; the three dots are gone. The same
  actions are on the row for screen readers.
- **Writing a review** is a page (`/write-review`), not a box in a card: large plain
  text on the title's colour, four starters, and a draft that survives closing it.
- **Profile, View profile and Edit profile** share a cover: the photo and name on the
  colours of that photo, or teal without one (`components/profile-hero.tsx`). A wall of posters was tried
  and dropped: it passed for a banner the person had chosen. Edit profile previews
  what you type.
- **Every pushed page** uses one frame (`AmbientPage`): a clear header over the colour
  of the page's first poster.
- **Statistics**: watch time first, then one chart per question.
- **Search** has Movies & TV | People. A leading `@` still means people.
- **One theme for the whole app**: `ThemePreferenceProvider` decides the scheme and every
  component reads it from there (`hooks/use-color-scheme.ts`), never from React Native.
  React Native waits for an iOS event per component, and a missed one left dark-theme
  text on light pages.
- **A control is always darker than a light page**, whatever poster colours it, and a
  segmented control is a white key on a grey track, as on iOS. The first greys matched the
  colour behind them and Search's controls disappeared (`surfaces-contrast.test.ts`).
- **Tests**: Jest + React Native Testing Library, in CI. They lock the rating drag,
  swipes, haptics and tab behaviour as they were before the redesign.

## Not done, on purpose

- The poster zooming into the title page (`Link.AppleZoom`): iOS 18+ only, and it
  replaces the slide-up and pull-to-close this redesign had to preserve.
- "People you may know" in the Feed: it had no data behind it. Built later, ADR 0043.

## Consequences

- Installed builds are unaffected. Feed rows cached by an older version have no
  poster path and render without one.
- `expo-glass-effect` is now a direct dependency (it already shipped with
  expo-router), so no new native code.
