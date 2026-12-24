# WatchBuddy 🎬

A cross-platform mobile app to track the movies and TV series you watch, turn that
history into rich statistics, and follow what your friends are watching and rating.
Built personal-core-first on a social-ready foundation, with ready-to-use importers
for your TV Time history and for WatchBuddy export files.

> React Native + Expo + Supabase. iOS and Android from one codebase.

---

## 📲 Download

### iPhone — [on the App Store](https://apps.apple.com/app/id6791142403)

WatchBuddy is live on the App Store as **WatchBuddy: Movie & TV Tracker**.

### Android — coming soon to Google Play

The Google Play release is on its way. Until then, install the latest Android build directly:

### [⬇️ Download the APK](https://github.com/RobertJmek/WatchBuddy/releases/latest/download/watchbuddy-android-arm64.apk) &nbsp;·&nbsp; ~39 MB

1. Open that link **on your Android phone** and download the file.
2. Tap it; if prompted, allow your browser/Files app to *install unknown apps*.
3. If Play Protect warns it wasn't scanned, choose **More details → Install anyway** — normal for
   apps installed outside the Play Store.

Runs on any 64-bit Android phone (~2017 and newer); no account, no expiry. The link always points
to the newest [release](https://github.com/RobertJmek/WatchBuddy/releases/latest). There is no
iOS equivalent of this file — on iPhone, use the App Store link above.

---

## Features

### Discover
- **Live search-as-you-type** across movies and TV (TMDB), proxied through the backend;
  results span multiple TMDB pages for deep matches. Short titles (*It*, *Up*, *M*) are
  reachable too — the magnifier button, or the keyboard's Search key, searches whatever is
  in the box.
- **Hot this week** — trending movies and TV shown by default on the Search tab as horizontal
  poster shelves; tap a shelf header to browse the whole feed as a grid.
- **People search:** the *People* segment (or a leading `@`) finds other users by username or
  name, so you can follow them; before you type, it suggests people.
- **Up next** — the Library opens on the next episode of every show you're watching, with a
  one-tap log and undo.
- Full **title detail** — poster, overview, TMDB / IMDb / WatchBuddy ratings, and seasons/episodes.

### Track
- **Library** grouped by status — watchlist / watching / completed / on-hold / dropped —
  laid out as poster shelves, each expandable into a full grid.
- **Filter your library** on four axes — **type** (movies / TV), **genre**, **release year**
  and **your own rating** — from a sheet behind the filter icon. Genres stack (picking two
  asks for titles carrying **both**); year and rating are drag-to-set range sliders. Active
  filters show as chips you can tap off one at a time, the header counts `12 of 340 Titles`,
  and the filter follows you when you open a shelf into its full grid — where you can adjust
  it again without disturbing the Library behind you.
- **Favorites** — heart any movie or show; a Favorites shelf you can narrow by type like any
  other.
- **Episode-level check-off**, with **rewatch logging per episode, per season, and per series**.
- **Movie watch logging** (rewatches included).
- **Rating or completing counts as watched** — a first rating, or marking a title Completed,
  logs the watch for you (a movie once; a series' aired, unwatched episodes), with an Undo.
  Rating a series you've already started logs nothing — only Completed fills in the rest.
- **Hold menu** — hold any poster or title row and it lifts out of a blurred page with a menu
  under it: log a watch, favorite, Watchlist, rate, share, or move it to another status. Slide
  to an option and let go; one touch does it all.
- **Swipe to log** — swipe a Search result, a season on a series' page, or a season's episode
  **right** to log a watch, **left** to undo; a movie logs one watch, while a whole series or a
  whole season logs with a longer swipe.
- **Log whole series** — one tap adds a watch to every aired episode and marks the series
  Completed; underneath, "Watched N×" counts your complete watch-throughs (with the date of
  the last one), and "Undo last" takes the latest one off.
- A dated **Diary** of everything you've watched, filterable by **all time / week / month / year /
  custom range**, with **editable watch dates** (grouped episode entries move together).
- **Search inside Library and Diary** — a toggleable title search that composes with the
  existing status/period filters.
- **10-point ratings with optional reviews** for movies and shows — **edit or delete your own
  review** anytime from its page (deleting keeps your score, just clears the text).

### Statistics (from your profile)
- Hero totals — total time watched, this-year totals, titles / movies / episodes.
- **Trends** — last-12-months activity and watch **patterns** (busiest weekday, biggest day,
  current & longest streaks, busiest month).
- **Top people** — most-watched directors and actors.
- **Taste insights** — average rating by genre, highest rated, most rewatched.
- **Breakdowns** — genre, decade, language, movie/TV split, library status, and top networks.

### Social & community
- **Activity feed** (its own tab, **Activity | Notifications**) — the *Activity* half is a
  reverse-chronological stream of what the people you follow do: watches, ratings, reviews,
  follows, and review likes/replies (binge episodes collapse into one "watched N episodes"
  row). It is an **inbox**, not an endless timeline: anything newer than your last visit stays until
  you've seen it; after that, an item drops off once it is more than ~24h older than your
  latest visit.
- **In-app notifications** — likes and replies on your reviews, plus new followers, delivered
  live over Supabase Realtime. They live on the feed tab's **own segment**, with the unread
  count on both the tab badge and the segment label — and the badge clears when you actually
  open that segment, not merely when you land on the tab. **Swipe one right to dismiss it**
  (with a few seconds to undo); new activity on a dismissed notification brings it back.
  Activity rows swipe away the same way; that choice is kept on the phone only.
- **Push notifications** (iOS + Android, if you allow them) — every in-app notification also
  reaches your phone, in the same words; tapping one opens the review or profile. Likes and
  follows are grouped and sent at most once an hour per review. Switch replies, likes and new
  followers on or off in **Profile → Notifications**.
- **Weekly reminder** — Sunday at 19:00 on your phone's clock, one push about your week: a
  recap of what you logged, the next episode of a show you're watching, or what the people you
  follow have been watching. Tapping it opens **Your week**: your numbers, a card per show
  with its next episode and a Log button, what each friend watched, and this week's posters.
  A fourth switch in **Profile → Notifications** turns it off.
- **Year recap** — in January, one push opens your year as a story: hours watched, every movie,
  the show you watched most, your highest rated, genres, months, what was popular on WatchBuddy
  and what kind of viewer you are. Any card can be shared as a picture. It has its own switch,
  and all January it is on **Profile** too.
- **Asymmetric follow** — follow anyone instantly; see follower / following counts and lists.
- **Suggested people** — who follows you, who the people you follow follow, and who watched the
  same titles, each with the reason. In **Search → People** and on the Feed; × removes a
  suggestion.
- **Public profiles** (`/user/[id]`) — avatar, bio, follower counts, a compact stats summary,
  a **taste summary** (top genres + favorite directors), and **Watching now / Favorites /
  Recently completed** shelves alongside recent activity, plus everything they've **rated**
  (posters with their score) and **reviewed**, each opening a full list sortable by recent,
  highest or lowest. **Share** (top right) sends a link to a small page that opens the profile
  in the app, or offers the App Store / Android download.
- **Community ratings per title** — an aggregate **WatchBuddy score** (mean + count) shown
  beside the TMDB/IMDb badges.
- **Community reviews** — read everyone's written reviews on a title, with **people you follow
  surfaced first**; preview on the detail screen and a full `See all` reviews screen.
- **Report and block** — hold a review or reply, or tap **⋯** on a profile, for **Report**
  (spam, harassment, spoilers or other; the item disappears for you at once) and **Block**.
  A block is **mutual**: you stop seeing each other's reviews, replies, likes and activity,
  you stop following each other, and neither of you can follow, reply to or like the other.
  It is enforced in the database, so it holds even on older builds. Manage it under
  **Edit profile → Blocked accounts**. Reports land in a table the developer reviews.

### Account & platform
- **Auth** — passwordless email one-time code, Google sign-in (OAuth), and Sign in with Apple on iOS.
- **First-run onboarding** — new accounts are gently prompted to set a username and photo so
  friends can find and follow them; skippable and shown once.
- **Editable profile** — display name, unique username, bio, and a photo you frame in a circle
  (drag and pinch), the same shape as your avatar. Save stays pinned at the bottom.
- **Import & export your data** — one **Import your data** hub (bottom of Edit Profile) brings in
  your **TV Time** history (pick your GDPR export ZIP → shows, episode/movie watches, rewatches
  and favorites with their original dates) or the **watch history from a WatchBuddy export JSON**
  — including someone else's, adopting it as your own. You can **export everything** your account
  stores as one JSON file the same way.
- **About** (the **ⓘ** on Profile) — the exact version and build you're running, tappable to
  copy for a bug report, plus the privacy policy, support, account-deletion and
  safety-standards pages, opened in-app.
- **Appearance** — light / dark / system theme toggle (persisted), teal accent throughout.
- **Accessibility** — every control is labelled for VoiceOver / TalkBack, toggles announce which
  state they're in, and the gesture-only actions have non-gesture equivalents: swipe-to-log,
  swipe-to-dismiss and the two-thumb filter sliders are all reachable from a screen reader.
  All text meets WCAG AA contrast (4.5:1) in both themes (ADR 0029).
- **Offline** — read data (Library / Diary / Stats / profiles) is cached and persisted, so the
  app cold-opens and browses offline.
- **Swipe navigation** — swipe between the four tabs and between the Feed's Activity and
  Notifications; swipe right anywhere on a pushed screen to go back (both platforms); swipe
  left on a title to reach its reviews; a title or a review thread opens from the bottom and
  pulling it down closes it (past the top on iOS, from the top of the page on Android).
- **Polish** — press/entry animations and skeleton loading states across all screens.
- **First run** — a welcome screen before sign-in, a profile step (photo, username, bio), then six hands-on tutorial cards (log, rate, file, hold, follow, swipe), replayable from About.
- **Tips for hidden gestures** — one line where a gesture works and nothing on screen gives it
  away (hold a poster in the Library, swipe a season to log it, swipe a notification to dismiss
  it). Each shows once and leaves when you do the gesture or tap *Got it*.

---

## Tech stack

| Layer | Choice |
|---|---|
| App | React Native + Expo (Expo Router, file-based routes), TypeScript |
| Data / cache | TanStack Query with AsyncStorage persistence (instant cold-open) |
| Backend | Supabase — Postgres with Row-Level Security, Auth, Storage |
| Metadata | TMDB (primary) + optional OMDb fallback for IMDb ratings |
| TMDB access | A Supabase **Edge Function** (`tmdb-proxy`) that hides API keys and caches metadata into Postgres so **stats run as SQL aggregations**, not live API fan-out |

**Data model (Postgres):** a shared catalog cache (`titles`, `seasons`, `episodes`, `genres`,
`people`, `credits`, `networks`) plus per-user, RLS-isolated data (`profiles`, `follows`,
`library_items`, `episode_watches`, `movie_watches`, `ratings`, `review_likes`, `review_replies`,
`notifications`, `push_tokens`, `blocks`, `reports`) and server-only `rate_limits`,
`weekly_reminders` and `year_recaps` tables. Watch data is
readable by any signed-in user (public-diary model) except across a block; writes stay
owner-only.

---

## Project structure

```
src/
  app/                     Expo Router routes
    (app)/                 Authenticated tabs: Feed, Library, Search, Profile
    title/[id]/            Title detail (index) + community reviews
    user/[id]/             Public profile (index) + followers / following + ratings
    review/[ratingId]/     Review thread (index) + likes
    season, diary, stats, edit-profile, blocked, library-section, trending-section,
    about, onboarding, sign-in, auth-callback
    import-data (chooser) → import-tvtime / import-watchbuddy
  components/              Reusable UI (avatar, poster shelf, watch bars, rating/review rows,
                           follow button, user row, …)
  lib/                     supabase client, query client, TMDB client, and data modules
                           (library, library-filter, watches, ratings, stats, social,
                           profile, genres, export, moderation, …)
    keys.ts                Every TanStack Query key, one root per resource
    navigation.ts          openTitle() — the one place that knows the title route
    tvtime/                In-app TV Time import engine (parse, resolve, status, db, engine)
    wb-import/             WatchBuddy-export import engine (parse, db, engine)
    import-core/           What both importers share: the run loop and the watch inserts
.github/workflows/         CI: type-check + lint + knip on every push and pull request
scripts/                   TV Time importer CLI (import_tvtime.py + docs) and app-icon generator
supabase/
  migrations/              SQL schema + RLS, applied in order (0001 init, 0002 favorites,
                           0003 avatars, 0004 follows + public reads, 0005 episode cache,
                           0006 review likes, 0007 review replies, 0008 notifications,
                           0009 activity feed, 0010 feed seen-watermark,
                           0011 feed seen-window, 0012 ratings entity index,
                           0013 get_stats RPC, 0014 follow notifications,
                           0015 like_count compat shim,
                           0016 notification dismissal,
                           0017 backend hardening, 0018 rate limits,
                           0019 rate-limit execute grant,
                           0020 blocks + reports, 0021 text limits + review fixes,
                           0022 random default display name,
                           0023 watched titles have a status, 0024 index drift,
                           0025 advisor fixes, 0026 avatar hardening,
                           0027 write budgets, 0028 avatar size limit,
                           0029 push notifications, 0030 weekly reminder,
                           0031 year recap,
                           0032 suggested people)
  functions/               Edge Functions (tmdb-proxy, delete-account)
```

---

## Getting started

### Prerequisites
- Node.js + npm
- Xcode (iOS) / Android Studio (Android) for a development build
- A Supabase project and a TMDB API token

### 1. Install
```bash
npm install
```

### 2. Configure environment
Copy the example env file and fill in your Supabase values (Settings → API). These are safe for
the client; **never** put the `service_role` or any secret key here.
```bash
cp .env.example .env
```
```
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_ANON_KEY=...
```

### 3. Set up the backend
- Apply the migrations in `supabase/migrations/` **in order** (Supabase SQL Editor or CLI):
  `0001_init` → `0002_favorites` → `0003_avatars` → `0004_follows` →
  `0005_episodes_cached_at` → `0006_review_likes` → `0007_review_replies` →
  `0008_notifications` → `0009_feed` → `0010_feed_seen` → `0011_feed_seen_window` →
  `0012_ratings_entity_index` → `0013_get_stats_rpc` → `0014_follow_notifications` →
  `0015_like_count_compat` → `0016_notification_dismiss` →
  `0017_backend_hardening` → `0018_rate_limits` →
  `0019_rate_limit_execute_grant` → `0020_blocks_reports` → `0021_review_findings` →
  `0022_random_display_name` → `0023_watched_titles_have_status` → `0024_index_drift` →
  `0025_advisor_security` → `0026_avatar_hardening` → `0027_write_budgets` →
  `0028_avatar_size_limit` → `0029_push_notifications`.
- Set the Edge Function secret and deploy:
  ```bash
  supabase secrets set TMDB_API_KEY='<your-tmdb-token>' --project-ref <ref>
  supabase functions deploy tmdb-proxy --project-ref <ref>
  supabase functions deploy delete-account --project-ref <ref>
  ```
  (Optional: also set `OMDB_API_KEY` to enable IMDb ratings.)

  **Order matters:** `tmdb-proxy` writes `titles.imdb_checked_at` and spends
  from the rate-limit buckets, both of which `0017`/`0018` create — apply the
  migrations first.

### 4. Run
A **development build** is required (OAuth deep links and native modules don't work in Expo Go):
```bash
npx expo run:ios       # or: npx expo run:android
```
This installs a debug build that loads its JavaScript from the Metro dev server
(`npx expo start`), so during development the device must reach your machine over the network.

#### Run on a physical device
- **iPhone (free Apple ID):** plug in over USB and set your signing team once in Xcode
  (`open ios/WatchBuddy.xcworkspace` → target → *Signing & Capabilities* → *Automatically manage
  signing*), then `npx expo run:ios --device`. A free Apple ID works, but the install expires
  after ~7 days — re-run to refresh. First launch needs the profile trusted under
  *Settings → General → VPN & Device Management*.
- **Android:** enable *USB debugging*, plug in, then `npx expo run:android`. Requires the Android
  SDK; if `adb`/Gradle can't be found, export `ANDROID_HOME` (e.g. `$HOME/Library/Android/sdk`)
  and add its `platform-tools` to `PATH`.

#### Standalone install (no Metro, no computer)
A release binary bundles the JS inside the app, so it runs entirely on its own — it only needs
internet to reach Supabase/TMDB, not your Mac:
```bash
# Android — a sideloadable APK (debug-keystore signed; fine for personal use, not Play-Store-ready)
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk   (install: adb install -r <apk>)

# iOS — a standalone Release build installed over the cable (free Apple ID: same ~7-day expiry)
npx expo run:ios --configuration Release --device
```
> iOS has no freely-sideloadable equivalent of an APK. iOS builds ship to the **App Store**,
> with **TestFlight** for testing first (EAS cloud build signed with a distribution certificate).
> The signing credentials and pipeline notes live outside the repo.

> **Gradle 9 / Android builds:** React Native pins an old `foojay-resolver-convention` plugin that
> breaks on the Gradle 9 wrapper it ships (`JvmVendorSpec … IBM_SEMERU`). A `patch-package` patch
> in `patches/` bumps it and is applied automatically on `npm install` via the `postinstall`
> hook — no action needed.

> **Heads-up for contributors:** after moving an Expo Router file into a directory
> (e.g. `foo/[id].tsx` → `foo/[id]/index.tsx`), run `npx expo export --clear` — a stale
> Metro cache otherwise throws a spurious `package.json does not exist` error.

---

## Import & export your data

Everything lives under **Edit Profile → Import your data**, a chooser between two sources.

**From TV Time:** pick your TV Time GDPR export ZIP and WatchBuddy fills in your followed shows
(with inferred statuses), every episode watch, rewatches, movie watches, and favorites — matching
titles to TMDB via the `tmdb-proxy` Edge Function and skipping anything already imported (safe to
re-run). Titles it can't match automatically you resolve by hand in the flow.

**From a WatchBuddy export:** pick a WatchBuddy export JSON — including one produced by another
user — and its **watch history** (episode + movie watches, with original dates) is added to your
account as your own. Titles are re-matched through TMDB, so the shared catalog fills in on demand;
it never changes your library or ratings, and re-running never duplicates.

Both import paths run entirely as the signed-in user under Row-Level Security — no service-role key
involved. Your data can be pulled back out any time via **Edit Profile → Export your data** (one
JSON with everything your account stores; carries a `schema_version` so the WatchBuddy importer can
read it back).

**Power-user CLI (legacy):** the original Python script does the same migration offline against
your own Supabase project using `EXPO_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`TMDB_API_KEY`, and `WATCHBUDDY_USER_ID` env vars. See **[`scripts/import_tvtime.md`](scripts/import_tvtime.md)**
for that walkthrough. Both paths are idempotent and interoperate (either can run after the other).

---

## Checks

```bash
npm run typecheck                # tsc --noEmit (strict)
npm run lint                     # expo lint
npm run knip                     # unused files, exports and dependencies
npx expo export --platform ios   # bundle without a device (catches route/import breaks)
```

The first three run in **GitHub Actions on every push and pull request**
(`.github/workflows/ci.yml`), where lint is enforced at zero warnings
(`npm run lint:ci`). Neither a type error, a lint warning nor dead code can
reach `main` unnoticed. Nothing else runs in CI — there is no test suite, and
`expo export` is a slow way to learn what `tsc` already said.

Note that CI regenerates `expo-env.d.ts` before type-checking: the file is
gitignored by Expo's own template but supplies the ambient `expo/types`
declarations, so without it `tsc` fails in a fresh checkout on code that
compiles fine locally.

---

## Status

The personal core is complete — tracking, library/diary search, editable watch dates, a full
statistics tab, offline read cache, and email + Google + Apple auth — on a teal light/dark design.
The **social layer** is live: user search, follows, rich public profiles (taste summary +
shelves), community ratings/reviews per title, **threaded review replies**, **realtime
in-app notifications** (replies, likes and new followers, delivered over Supabase Realtime), and a
**following activity feed** that folds those notifications into an inbox on its own tab. The
**TV Time importer** now runs **in the app** (pick your GDPR ZIP; matches through the Edge
Function, manual-match UI for the rest), alongside a **WatchBuddy-export importer** (ingest an
export JSON — even another user's — as your own watch history) and a **GDPR-style data export**,
all under one "Import your data" hub. Title screens serve from a **read-through Postgres cache**
with stale fallbacks and request timeouts, so browsing stays fast and keeps working even when
TMDB is down.

**Distribution:** iOS is **live on the [App Store](https://apps.apple.com/app/id6791142403)** (TestFlight for testing first).
Android ships as a free sideload APK (GitHub releases) and is **coming soon to Google Play**
(in closed testing now).

**Planned next:** the Google Play production release, a PRO tier (ad-free) with AdMob
banners, and over-the-air updates (EAS Update).
