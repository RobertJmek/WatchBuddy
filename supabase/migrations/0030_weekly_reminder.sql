-- 0030: weekly reminder (ADR 0040).
--
-- Once a week, Sunday 19:00 in the phone's time zone, every user with the switch
-- on gets one push about their week: a recap, the next episode of a show they're
-- watching, or what the people they follow logged (weighted 50/25/25 among the
-- ones that apply, never the same one two Sundays running), else a generic line.
-- A tap opens the app's "Your week" screen (`/your-week`), whose data comes from
-- get_your_week().
--
--   pg_cron (hourly, Sun + Mon UTC) → send_weekly_reminders() → pg_net → Expo
--
-- Backward compatible (rule 0): new columns, a new table, a new three-argument
-- overload of register_push_token (the two-argument one is untouched, and a call
-- with two named arguments still resolves to it), new functions and a cron job. Builds up to 1.33.0 never send a time zone, and a token without one is
-- never sent the reminder: no switch for it there, no Android channel.

-- Supabase's documented install (docs/guides/cron/install). Schedules are in UTC.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- --- tokens --------------------------------------------------------------
alter table public.push_tokens
  add column weekly boolean not null default true,
  add column tz     text;

comment on column public.push_tokens.weekly is
  'The phone''s Weekly reminder switch (0030). On by default.';
comment on column public.push_tokens.tz is
  'The phone''s IANA time zone, sent by builds that know the weekly reminder (0030). '
  'Null = an older build: never sent the reminder.';

grant update (weekly) on public.push_tokens to authenticated;

-- What the new build calls. Does everything the two-argument version does, then
-- records the time zone. A token that changes hands starts with the switch on,
-- like the other three. A zone Postgres doesn't know is stored as null rather
-- than refused: the phone keeps its other pushes and only misses the reminder.
create function public.register_push_token(p_token text, p_platform text, p_tz text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me   uuid := auth.uid();
  prev uuid;
  v_tz text := p_tz;
begin
  if char_length(v_tz) > 64 then
    v_tz := null;
  end if;
  begin
    perform now() at time zone v_tz;
  exception when others then
    v_tz := null;
  end;

  select user_id into prev from push_tokens where token = p_token;
  perform register_push_token(p_token, p_platform);

  update push_tokens
     set tz     = v_tz,
         weekly = case when prev = me then weekly else true end
   where token = p_token and user_id = me;
end;
$$;

revoke execute on function public.register_push_token(text, text, text) from public, anon;
grant execute on function public.register_push_token(text, text, text) to authenticated;

-- --- state ---------------------------------------------------------------
-- One row per user who has been sent a reminder: when, which variant (so the
-- next one differs), and where the generic lines are in their rotation.
-- Server-only: RLS on, no policies, no grants.
create table public.weekly_reminders (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  sent_at      timestamptz not null,
  variant      text not null check (variant in ('recap', 'show', 'friends', 'generic')),
  generic_step integer not null default 0
);

alter table public.weekly_reminders enable row level security;
revoke all on public.weekly_reminders from anon, authenticated;

-- --- up next ------------------------------------------------------------
-- For each series in the user's Watching list: the first aired episode after the
-- furthest one they've seen, if they haven't seen it. Air dates come from cached
-- episodes, so a season nobody opened can't supply one. Used by the reminder's
-- "show" variant and the Your week screen.
create function public.next_episodes(p_user uuid, p_today date)
returns table (
  title_id       uuid,
  last_at        timestamptz,
  episode_id     uuid,
  season_number  integer,
  episode_number integer,
  episode_name   text,
  still_path     text
)
language sql
stable
set search_path = public
as $$
  select w.title_id, w.last_at, nx.id, nx.season_number, nx.episode_number, nx.name,
         nx.still_path
    from (select ew.title_id,
                 max(ew.watched_at) as last_at,
                 max(array[e.season_number, e.episode_number]) as furthest
            from episode_watches ew
            join episodes e on e.id = ew.episode_id
           where ew.user_id = p_user
             and exists (select 1 from library_items li
                          where li.user_id = p_user and li.title_id = ew.title_id
                            and li.status = 'watching')
           group by ew.title_id) w
    cross join lateral (
      select e.id, e.season_number, e.episode_number, e.name, e.still_path
        from episodes e
       where e.title_id = w.title_id
         and e.season_number >= 1
         and e.air_date <= p_today
         and array[e.season_number, e.episode_number] > w.furthest
         and not exists (select 1 from episode_watches x
                          where x.user_id = p_user and x.episode_id = e.id)
       order by e.season_number, e.episode_number
       limit 1) nx
$$;

revoke execute on function public.next_episodes(uuid, date) from public, anon, authenticated;

-- --- friends' week -------------------------------------------------------
-- Each title someone the user follows logged since p_from, with its latest watch.
-- A block in either direction hides that person. Used by the reminder's "friends"
-- variant and the Your week screen, so the two always agree.
create function public.friends_week(p_user uuid, p_from timestamptz)
returns table (followee_id uuid, title_id uuid, last_at timestamptz)
language sql
stable
set search_path = public
as $$
  select f.followee_id, w.title_id, max(w.watched_at)
    from follows f
    join (select user_id, title_id, watched_at from episode_watches
          union all
          select user_id, title_id, watched_at from movie_watches) w
      on w.user_id = f.followee_id and w.watched_at >= p_from
   where f.follower_id = p_user
     and not exists (select 1 from blocks b
                      where (b.blocker_id = p_user and b.blocked_id = f.followee_id)
                         or (b.blocker_id = f.followee_id and b.blocked_id = p_user))
   group by f.followee_id, w.title_id
$$;

revoke execute on function public.friends_week(uuid, timestamptz) from public, anon, authenticated;

-- --- the Your week screen -----------------------------------------------
-- Everything the screen shows about the caller's week, in one call:
--   {from, episodes, movies, minutes,
--    watching: [≤ 10 series, most recent first, with the next episode],
--    friends:  [≤ 10 people, most titles first, each with ≤ 4 titles],
--    log:      [≤ 20 distinct titles, latest first]}
-- p_tz = the phone's time zone; the week starts Monday 00:00 there, as in the Diary.
create function public.get_your_week(p_tz text)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me        uuid := auth.uid();
  local_now timestamp;
  week_from timestamptz;
  result    jsonb;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_tz is null or char_length(p_tz) > 64 then
    raise exception 'invalid time zone' using errcode = '22023';
  end if;
  begin
    local_now := now() at time zone p_tz;
  exception when others then
    raise exception 'invalid time zone' using errcode = '22023';
  end;
  week_from := date_trunc('week', local_now) at time zone p_tz;

  with mine as (
    select 'ep' as kind, ew.title_id, ew.watched_at,
           coalesce(e.runtime, t.runtime, 0) as minutes
      from episode_watches ew
      join episodes e on e.id = ew.episode_id
      join titles t on t.id = ew.title_id
     where ew.user_id = me and ew.watched_at >= week_from
    union all
    select 'mv', mw.title_id, mw.watched_at, coalesce(t.runtime, 0)
      from movie_watches mw
      join titles t on t.id = mw.title_id
     where mw.user_id = me and mw.watched_at >= week_from
  ),
  fw as materialized (
    select * from friends_week(me, week_from)
  ),
  people as (
    select followee_id, count(*) as n, max(last_at) as last_at
      from fw group by followee_id
     order by n desc, last_at desc
     limit 10
  )
  select jsonb_build_object(
    'from',     week_from,
    'episodes', (select count(*) from mine where kind = 'ep'),
    'movies',   (select count(*) from mine where kind = 'mv'),
    'minutes',  (select coalesce(sum(minutes), 0) from mine),
    'watching', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title_id',       n.title_id,
               'tmdb_id',        t.tmdb_id,
               'title',          t.title,
               'poster_path',    t.poster_path,
               'backdrop_path',  t.backdrop_path,
               'episode_id',     n.episode_id,
               'season_number',  n.season_number,
               'episode_number', n.episode_number,
               'episode_name',   n.episode_name,
               'still_path',     n.still_path)
             order by n.last_at desc)
        from (select * from next_episodes(me, local_now::date)
               order by last_at desc limit 10) n
        join titles t on t.id = n.title_id), '[]'::jsonb),
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id',      p.id,
               'username',     p.username,
               'display_name', p.display_name,
               'avatar_url',   p.avatar_url,
               'titles',       pe.n,
               'posters',      coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'tmdb_id',     t.tmdb_id,
                          'media_type',  t.media_type,
                          'title',       t.title,
                          'poster_path', t.poster_path)
                        order by x.last_at desc)
                   from (select * from fw
                          where fw.followee_id = pe.followee_id
                          order by last_at desc limit 4) x
                   join titles t on t.id = x.title_id), '[]'::jsonb))
             order by pe.n desc, pe.last_at desc)
        from people pe
        join profiles p on p.id = pe.followee_id), '[]'::jsonb),
    'log', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title_id',    t.id,
               'tmdb_id',     t.tmdb_id,
               'media_type',  t.media_type,
               'title',       t.title,
               'poster_path', t.poster_path)
             order by w.last_at desc)
        from (select title_id, max(watched_at) as last_at from mine
               group by title_id order by last_at desc limit 20) w
        join titles t on t.id = w.title_id), '[]'::jsonb)
  )
  into result;
  return result;
end;
$$;

revoke execute on function public.get_your_week(text) from public, anon;
grant execute on function public.get_your_week(text) to authenticated;

-- --- the message ---------------------------------------------------------
-- The week's push for one user: {variant, title, body}. p_from = Monday 00:00 in
-- their time zone, p_today = their local date. Reads only; the caller records it.
create function public.weekly_reminder_message(
  p_user uuid, p_from timestamptz, p_today date, p_last text, p_step integer
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  n_ep     integer;
  n_mv     integer;
  n_titles integer;
  one_name text;
  show     record;
  people   integer;
  f_titles integer;
  top_name text;
  top_n    integer;
  cands    text[] := '{}';
  total    numeric := 0;
  r        numeric;
  c        text;
  pick     text;
  head     text;
  body     text;
begin
  -- Recap: what they logged since Monday.
  select count(*) filter (where w.kind = 'ep'),
         count(*) filter (where w.kind = 'mv'),
         count(distinct w.title_id),
         min(t.title)
    into n_ep, n_mv, n_titles, one_name
    from (select 'ep' as kind, title_id from episode_watches
            where user_id = p_user and watched_at >= p_from
          union all
          select 'mv', title_id from movie_watches
            where user_id = p_user and watched_at >= p_from) w
    join titles t on t.id = w.title_id;
  if n_titles > 0 then
    cands := array_append(cands, 'recap');
  end if;

  -- Show: the Watching series they watched most recently that has a next episode.
  select t.title, n.season_number, n.episode_number
    into show
    from next_episodes(p_user, p_today) n
    join titles t on t.id = n.title_id
   order by n.last_at desc
   limit 1;
  if show.title is not null then
    cands := array_append(cands, 'show');
  end if;

  -- Friends: people they follow (no block either way) who logged a title since
  -- Monday. The most active one is named.
  with fw as (
    select followee_id, title_id from friends_week(p_user, p_from)
  ), top as (
    select followee_id, count(*) as n from fw
     group by followee_id
     order by count(*) desc, followee_id
     limit 1
  )
  select (select count(distinct followee_id) from fw),
         (select count(distinct title_id) from fw),
         (select coalesce(nullif(btrim(p.display_name), ''), '@' || p.username, 'Someone')
            from top left join profiles p on p.id = top.followee_id),
         (select n from top)
    into people, f_titles, top_name, top_n;
  if people > 0 then
    cands := array_append(cands, 'friends');
  end if;

  -- Never the same variant two Sundays running, unless it's the only one.
  if cardinality(cands) > 1 then
    cands := array_remove(cands, p_last);
  end if;

  if cardinality(cands) = 0 then
    pick := 'generic';
  else
    -- Weighted draw: recap 2, show 1, friends 1 (50/25/25 when all apply).
    foreach c in array cands loop
      total := total + case c when 'recap' then 2 else 1 end;
    end loop;
    r := random() * total;
    foreach c in array cands loop
      r := r - case c when 'recap' then 2 else 1 end;
      if r < 0 then
        pick := c;
        exit;
      end if;
    end loop;
    pick := coalesce(pick, cands[cardinality(cands)]);
  end if;

  if pick = 'recap' then
    if n_titles = 1 then
      head := 'Your week: ' || one_name;
    else
      head := 'Your week: ' || concat_ws(', ',
        case when n_ep > 0 then n_ep || case when n_ep = 1 then ' episode' else ' episodes' end end,
        case when n_mv > 0 then n_mv || case when n_mv = 1 then ' movie' else ' movies' end end);
    end if;
    body := 'Watched anything else? Add it before the week ends.';
  elsif pick = 'show' then
    head := 'Still watching ' || show.title || '?';
    body := format('Up next: S%s E%s. Log it in a few taps.', show.season_number, show.episode_number);
  elsif pick = 'friends' then
    head := 'What did you watch this week?';
    if people = 1 then
      body := format('%s logged %s %s. What about you?', top_name, top_n,
                     case when top_n = 1 then 'title' else 'titles' end);
    else
      body := format('%s and %s %s logged %s titles. What about you?', top_name, people - 1,
                     case when people = 2 then 'other' else 'others' end, f_titles);
    end if;
  else
    case p_step % 3
      when 0 then
        head := 'What did you watch this week?';
        body := 'Log it in a few seconds and keep your stats complete.';
      when 1 then
        head := 'Your week in movies and TV';
        body := 'Add what you watched so it shows up in your stats.';
      else
        head := 'Anything good this week?';
        body := 'Log it now while you still remember.';
    end case;
  end if;

  return jsonb_build_object('variant', pick, 'title', head, 'body', body);
end;
$$;

revoke execute on function public.weekly_reminder_message(uuid, timestamptz, date, text, integer)
  from public, anon, authenticated;

-- --- sending -------------------------------------------------------------
-- Runs hourly. Sends to each user whose most recently used phone (with the switch
-- on and a time zone) is in Sunday 19:00–21:59 local and who hasn't had this
-- week's reminder; the later hours only catch a missed run. Returns how many
-- users were sent one.
-- ponytail: one Expo request per user (≤ 10 tokens); batch 100 messages a
-- request if the user count ever makes this slow.
create function public.send_weekly_reminders()
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  u         record;
  local_now timestamp;
  week_from timestamptz;
  st        weekly_reminders;
  msg       jsonb;
  msgs      jsonb;
  headers   jsonb := '{"Content-Type": "application/json"}';
  access    text;
  sent      integer := 0;
begin
  begin
    select decrypted_secret into access
      from vault.decrypted_secrets where name = 'expo_access_token';
  exception when others then
    access := null;
  end;
  if access is not null then
    headers := headers || jsonb_build_object('Authorization', 'Bearer ' || access);
  end if;

  for u in
    select distinct on (t.user_id) t.user_id, t.tz
      from push_tokens t
     where t.weekly and t.tz is not null
       and t.updated_at > now() - interval '90 days'
     order by t.user_id, t.updated_at desc
  loop
    begin
      local_now := now() at time zone u.tz;
      continue when extract(isodow from local_now) <> 7
                 or extract(hour from local_now) not between 19 and 21;
      week_from := date_trunc('week', local_now) at time zone u.tz;

      st := null;
      select * into st from weekly_reminders where user_id = u.user_id;
      continue when st.sent_at >= week_from;

      msg := weekly_reminder_message(u.user_id, week_from, local_now::date,
                                     st.variant, coalesce(st.generic_step, 0));

      select jsonb_agg(jsonb_build_object(
               'to',         t.token,
               'title',      msg ->> 'title',
               'body',       msg ->> 'body',
               'data',       jsonb_build_object('url', '/your-week'),
               'sound',      'default',
               'channelId',  'weekly',
               'threadId',   'weekly',
               'collapseId', 'weekly'))
        into msgs
        from push_tokens t
       where t.user_id = u.user_id and t.weekly and t.tz is not null
         and t.updated_at > now() - interval '90 days';

      perform net.http_post(
        url     := 'https://exp.host/--/api/v2/push/send',
        body    := msgs,
        headers := headers
      );

      insert into weekly_reminders (user_id, sent_at, variant, generic_step)
      values (u.user_id, now(), msg ->> 'variant',
              coalesce(st.generic_step, 0) + case when msg ->> 'variant' = 'generic' then 1 else 0 end)
      on conflict (user_id) do update set
        sent_at      = excluded.sent_at,
        variant      = excluded.variant,
        generic_step = excluded.generic_step;
      sent := sent + 1;
    exception when others then
      -- One user's failure must not stop everyone else's reminder.
      raise warning 'send_weekly_reminders(%): %', u.user_id, sqlerrm;
    end;
  end loop;
  return sent;
end;
$$;

revoke execute on function public.send_weekly_reminders() from public, anon, authenticated;

-- Sunday 19:00 local falls between Sunday 05:00 and Monday 07:00 UTC across every
-- zone (UTC+14 … UTC-12), so the job runs hourly on Sundays and Mondays (UTC).
select cron.schedule('weekly-reminder', '0 * * * 0,1', 'select public.send_weekly_reminders()');
