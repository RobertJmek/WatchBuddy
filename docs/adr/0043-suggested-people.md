# ADR 0043 — Suggested people

**Status:** accepted · migration 0032 + an app build (1.35.0, PR #156)

## Context

Finding someone to follow meant already knowing their username. A new account's Feed is
empty, and *Search → People* showed one line of text until something was typed. Robert
asked for suggested friends and agreed to the three reasons, both places and the use of
titles in common (2026-12-24).

## Decision

- **Three reasons, strongest first**, and every suggestion shows its own: *Follows you*,
  *Followed by Maya and Tom*, *12 titles in common*.
- **Titles in common** counts library rows that aren't on a watchlist (every watched title
  has one, 0023) and needs three of them: one or two popular titles say nothing. Watch
  history is already open to anyone signed in (0004); the row shows a number, never which.
- **Never suggested:** yourself, someone you follow, a block in either direction, an
  account without a username.
- **Where:** *Search → People* before anything is typed (rows), an empty Feed (the same
  rows), and one shelf above a Feed with activity. × on a row removes that person; × on
  the shelf puts the shelf away for good, and Search keeps the list.
- **Both choices live on the phone**, like a dismissed Activity row (ADR 0037): no table.
- **After Follow the person stays in place as Following** until the next refresh, so a slip
  can be undone where it happened.
- **One RPC**, `get_suggested_people(p_limit)`, `security invoker`, up to 50 people.

## Not done

- Contacts, or "people near you": both need a permission or data the app doesn't have.
- A fallback for someone with no follows, followers or watches: there is no honest reason
  to show, so the old hint stays.

## Consequences

- Installed builds are unaffected: one new function and one new index.
- The migration goes before the build. Without it the app keeps the old hint and shows no
  shelf (tested).
- 330 ms for 2,000 people with 300 titles each (local Postgres). If it grows, titles in
  common is the part to precompute.
