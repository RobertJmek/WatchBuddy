# ADR 0040 — Weekly reminder

**Status:** accepted · migration 0030 + a new app build

## Context

People rarely open the app unless something pulls them back. Pushes so far
(ADR 0039) only carry other people's activity, which a quiet account never gets.
Research before building (Braze, Airship, CleverTap, OneSignal): opt-ins who get
no pushes retain worse than opt-outs; people turn pushes off when they are
irrelevant or too frequent (2–4 a week already costs many); the best reminder
says what the user is missing, about them, in a friendly voice. Letterboxd and
Trakt have no "log your week" reminder that we could find.

## Decision

- **One push a week, Sunday 19:00 in the phone's own time zone.** The week is the
  Diary's week: Monday 00:00 local until the send.
- **Variants**, chosen once per user among those that qualify, weighted
  **recap 50 % / show 25 % / friends 25 %** (a missing variant's share is split
  among the rest), never the same variant two Sundays running when another
  qualifies. Generic only when none qualifies.
  1. **Recap** (logged ≥ 1 watch this week): "Your week: 5 episodes, 1 movie" /
     "Watched anything else? Add it before the week ends." Singulars; one kind
     only → only it; one title → its name.
  2. **Show** (a Watching series with an aired, unwatched episode in our cached
     episodes; the most recently watched one): "Still watching Severance?" /
     "Up next: S2 E4. Log it in a few taps."
  3. **Friends** (someone they follow logged ≥ 1 title, blocks in either
     direction excluded; it competes with the recap in the draw; the most active one is named, display name else
     @username): "What did you watch this week?" / "Ana and 2 others logged 6
     titles. What about you?" Titles = distinct movies and series.
  4. **Generic**, rotating a → b → c week to week: "What did you watch this
     week?" / "Log it in a few seconds and keep your stats complete." · "Your week
     in movies and TV" / "Add what you watched so it shows up in your stats." ·
     "Anything good this week?" / "Log it now while you still remember."
- **A tap opens a new "Your week" screen**, reachable only from this push, its
  data from one RPC (`get_your_week`, which shares `next_episodes` and
  `friends_week` with the push so the two agree): the week's dates; three stat
  cards (episodes, movies, time watched); **Up next**, a sideways row of cards,
  one per Watching series, each with the episode's still and a labelled
  "＋ Log S2 E4" button; once logged, the card moves on to the next episode
  (from the server, as the push computes it) with "✓ S2 E4 logged · Undo" under
  its button; **Friends this
  week**, one row per person (avatar, name, "3 titles", their posters), opening
  their profile; **Watched this week**, this week's posters, opening the Diary on Week;
  a pinned "Log something else" that returns to the Search tab (secondary while
  there are cards to log). A first version with a bare check circle and Activity
  cards was rejected by Robert as unclear: a circle reads as a selection state,
  an action needs a verb on a button.
- **No sunset.** It goes every Sunday; whoever doesn't want it turns it off. The
  existing 90-day stale-token rule still applies.
- **Switch:** `push_tokens.weekly`, on by default, fourth switch in Profile →
  Notifications ("Weekly reminder", note "Sunday evening: what you watched this
  week"). The `/allow-notifications` step shows it as a third example, so people
  know before they allow (App Store 4.5.4). Android channel `weekly`.
- **Only the new build receives it.** The new build registers its token with the
  phone's time zone (a new three-argument `register_push_token`; the two-argument
  one stays as is; a zone Postgres doesn't know is stored as null, so that phone
  keeps its other pushes and only misses the reminder). A token with no time zone (1.33.0) is never sent the reminder,
  so it can't land without a switch or in Android's fallback channel. Updating
  enrolls the user on the first start; a switch turned off stays off.
- **Sending:** `pg_cron` runs hourly on Sundays and Mondays UTC (Sunday 19:00
  local falls there in every zone) and picks users whose most recently used phone
  is in Sunday 19:00–21:59 local (later hours only catch a missed run) and who
  haven't had this week's push; messages go through `pg_net` to Expo, one request per user, the same Vault access token as 0029. One variant per user, sent to all
  their tokens with `weekly` on.

## Consequences

- Installed builds are unaffected: 0030 only adds (columns, a function overload,
  a cron job). 1.33.0's tokens have no time zone and are skipped; a tap on an
  unknown URL there would only open the app (`PUSH_URL` in `push.ts`).
- The show variant depends on cached episodes: a season nobody opened has no
  air dates, so its show doesn't qualify.
- Backend deploys before the build; the job is harmless until a token has a time zone.
