-- 0031: year recap (ADR 0042).
--
-- In January every phone that can open it gets one push, "Your 2026 is ready",
-- and a tap opens the year as a story (`/recap?year=2026`), whose data comes
-- from get_year_recap().
--
--   pg_cron (hourly, January) → send_year_recaps() → pg_net → Expo
--
-- Backward compatible (rule 0): one nullable column, a new table, new functions
-- and a cron job. A build that doesn't know the recap never sets the column, and
-- a phone without it is never sent the push.

-- --- the switch -----------------------------------------------------------
alter table public.push_tokens add column yearly boolean;

comment on column public.push_tokens.yearly is
  'The phone''s Year recap switch (0031). The app sets it to true the first time a '
  'build that has the recap registers. Null = an older build: never sent it.';

grant update (yearly) on public.push_tokens to authenticated;

-- A phone that changes accounts starts over, as register_push_token does for the
-- other switches; that function stays as shipped builds know it.
create function public.reset_yearly_switch()
returns trigger
language plpgsql set search_path = public
as $$
begin
  new.yearly := null;
  return new;
end;
$$;

create trigger push_tokens_new_owner
  before update of user_id on public.push_tokens
  for each row when (new.user_id is distinct from old.user_id)
  execute function public.reset_yearly_switch();

-- Who has been sent which year. Server-only: RLS on, no policies, no grants.
create table public.year_recaps (
  user_id uuid not null references auth.users (id) on delete cascade,
  year    integer not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, year)
);

alter table public.year_recaps enable row level security;
revoke all on public.year_recaps from anon, authenticated;

-- --- the story ------------------------------------------------------------
-- The caller's year in one call. p_tz = the phone's time zone, which decides
-- where the year starts and ends:
--   {year, minutes, episodes, movies (each counted once), titles (movies + shows),
--    rated_titles, streak (longest run of days), months: [12 watch counts],
--    movie_list: [≤ 30, latest first], shows: [≤ 5, most episodes first],
--    rated: [≤ 5 watched this year, by the caller's score], genres: [≤ 5],
--    popular: [≤ 5 titles most people here watched, seen = the caller did too]}
-- ponytail: `popular` is computed on every call; store it once a day if the year's
-- watches ever make this slow.
create function public.get_year_recap(p_year integer, p_tz text)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me        uuid := auth.uid();
  year_from timestamptz;
  year_to   timestamptz;
  result    jsonb;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_year is null or p_year not between 2000 and 2100 then
    raise exception 'invalid year' using errcode = '22023';
  end if;
  if p_tz is null or char_length(p_tz) > 64 then
    raise exception 'invalid time zone' using errcode = '22023';
  end if;
  begin
    year_from := make_timestamp(p_year, 1, 1, 0, 0, 0) at time zone p_tz;
    year_to   := make_timestamp(p_year + 1, 1, 1, 0, 0, 0) at time zone p_tz;
  exception when others then
    raise exception 'invalid time zone' using errcode = '22023';
  end;

  with mine as materialized (
    select 'ep' as kind, ew.title_id, ew.watched_at, ew.watched_at at time zone p_tz as lt,
           coalesce(e.runtime, t.runtime, 0) as minutes
      from episode_watches ew
      join episodes e on e.id = ew.episode_id
      join titles t on t.id = ew.title_id
     where ew.user_id = me and ew.watched_at >= year_from and ew.watched_at < year_to
    union all
    select 'mv', mw.title_id, mw.watched_at, mw.watched_at at time zone p_tz,
           coalesce(t.runtime, 0)
      from movie_watches mw
      join titles t on t.id = mw.title_id
     where mw.user_id = me and mw.watched_at >= year_from and mw.watched_at < year_to
  ),
  per_title as (
    select m.title_id, m.kind, count(*) as n, max(m.watched_at) as last_at,
           jsonb_build_object('title_id', t.id, 'tmdb_id', t.tmdb_id, 'media_type', t.media_type,
                              'title', t.title, 'poster_path', t.poster_path) as card
      from mine m join titles t on t.id = m.title_id
     group by m.title_id, m.kind, t.id
  ),
  rated as (
    select p.card || jsonb_build_object('value', r.value) as card, r.value, p.last_at
      from per_title p
      join ratings r on r.user_id = me and r.entity_id = p.title_id
                    and r.entity_type in ('movie', 'show')
  ),
  days as (
    select d, d - (row_number() over (order by d))::int as run
      from (select distinct lt::date as d from mine) x
  ),
  everyone as (
    -- Two people or more: one person's watch is not "popular", and stays theirs.
    select w.title_id, count(distinct w.user_id) as people, count(*) as n
      from (select user_id, title_id from episode_watches
             where watched_at >= year_from and watched_at < year_to
            union all
            select user_id, title_id from movie_watches
             where watched_at >= year_from and watched_at < year_to) w
     group by w.title_id
    having count(distinct w.user_id) > 1
     order by people desc, n desc, w.title_id
     limit 5
  )
  select jsonb_build_object(
    'year',         p_year,
    'minutes',      (select coalesce(sum(minutes), 0) from mine),
    'episodes',     (select count(*) from mine where kind = 'ep'),
    'movies',       (select count(*) from per_title where kind = 'mv'),
    'titles',       (select count(*) from per_title),
    'rated_titles', (select count(*) from rated),
    'streak',       (select coalesce(max(n), 0) from (select count(*) as n from days group by run) s),
    'months',       (select jsonb_agg(coalesce(c.n, 0) order by g.m)
                       from generate_series(1, 12) g(m)
                       left join (select extract(month from lt)::int as m, count(*) as n
                                    from mine group by 1) c on c.m = g.m),
    'movie_list',   coalesce((select jsonb_agg(card order by last_at desc)
                       from (select * from per_title where kind = 'mv'
                              order by last_at desc limit 30) x), '[]'::jsonb),
    'shows',        coalesce((select jsonb_agg(card || jsonb_build_object('episodes', n)
                                               order by n desc, last_at desc)
                       from (select * from per_title where kind = 'ep'
                              order by n desc, last_at desc limit 5) x), '[]'::jsonb),
    'rated',        coalesce((select jsonb_agg(card order by value desc, last_at desc)
                       from (select * from rated order by value desc, last_at desc limit 5) x),
                      '[]'::jsonb),
    'genres',       coalesce((select jsonb_agg(jsonb_build_object('name', name, 'count', n)
                                               order by n desc, name)
                       from (select g.name, count(*) as n
                               from per_title p
                               join title_genres tg on tg.title_id = p.title_id
                               join genres g on g.id = tg.genre_id
                              group by g.name order by n desc, g.name limit 5) x), '[]'::jsonb),
    'popular',      coalesce((select jsonb_agg(jsonb_build_object(
                                'title_id', t.id, 'tmdb_id', t.tmdb_id, 'media_type', t.media_type,
                                'title', t.title, 'poster_path', t.poster_path,
                                'seen', exists (select 1 from mine where title_id = t.id))
                              order by e.people desc, e.n desc, e.title_id)
                       from everyone e join titles t on t.id = e.title_id), '[]'::jsonb)
  )
  into result;
  return result;
end;
$$;

revoke execute on function public.get_year_recap(integer, text) from public, anon;
grant execute on function public.get_year_recap(integer, text) to authenticated;

-- --- sending ---------------------------------------------------------------
-- Runs hourly in January. Sends last year's recap to each user whose most recently
-- used phone is in 12:00–14:59 local and who hasn't had it, so whoever updates the
-- app later in the month still gets it, the next day at noon. Returns how many
-- were sent. To try it on one account from the SQL editor:
--   select send_year_recaps('2027-01-01 10:00+00', '<user id>');
-- ponytail: one Expo request per user, like send_weekly_reminders (0030).
create function public.send_year_recaps(p_now timestamptz default now(), p_only uuid default null)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  u         record;
  local_now timestamp;
  y         integer;
  n_ep      integer;
  n_mv      integer;
  head      text;
  body      text;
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
     where t.yearly and t.tz is not null
       and t.updated_at > p_now - interval '90 days'
       and (p_only is null or t.user_id = p_only)
     order by t.user_id, t.updated_at desc
  loop
    begin
      local_now := p_now at time zone u.tz;
      continue when extract(month from local_now) <> 1
                 or extract(hour from local_now) not between 12 and 14;
      y := extract(year from local_now)::int - 1;
      insert into year_recaps (user_id, year) values (u.user_id, y) on conflict do nothing;
      continue when not found;

      select count(*) filter (where kind = 'ep'), count(distinct title_id) filter (where kind = 'mv')
        into n_ep, n_mv
        from (select 'ep' as kind, title_id, watched_at from episode_watches where user_id = u.user_id
              union all
              select 'mv', title_id, watched_at from movie_watches where user_id = u.user_id) w
       where w.watched_at >= make_timestamp(y, 1, 1, 0, 0, 0) at time zone u.tz
         and w.watched_at < make_timestamp(y + 1, 1, 1, 0, 0, 0) at time zone u.tz;

      if n_ep + n_mv > 0 then
        head := format('Your %s is ready', y);
        body := format('You logged %s. See your year.', concat_ws(' and ',
          case when n_mv > 0 then to_char(n_mv, 'FM999,999') || case when n_mv = 1 then ' movie' else ' movies' end end,
          case when n_ep > 0 then to_char(n_ep, 'FM999,999') || case when n_ep = 1 then ' episode' else ' episodes' end end));
      else
        head := format('%s on WatchBuddy', y);
        body := 'See what everyone watched this year.';
      end if;

      select jsonb_agg(jsonb_build_object(
               'to',         t.token,
               'title',      head,
               'body',       body,
               'data',       jsonb_build_object('url', '/recap?year=' || y),
               'sound',      'default',
               'channelId',  'yearly',
               'collapseId', 'yearly'))
        into msgs
        from push_tokens t
       where t.user_id = u.user_id and t.yearly and t.tz is not null
         and t.updated_at > p_now - interval '90 days';

      perform net.http_post(
        url     := 'https://exp.host/--/api/v2/push/send',
        body    := msgs,
        headers := headers
      );
      sent := sent + 1;
    exception when others then
      -- One user's failure must not stop everyone else's (and undoes their row).
      raise warning 'send_year_recaps(%): %', u.user_id, sqlerrm;
    end;
  end loop;
  return sent;
end;
$$;

revoke execute on function public.send_year_recaps(timestamptz, uuid) from public, anon, authenticated;

-- 12:00–14:59 on 1 January falls in January UTC in every zone (UTC+14: 00:00 UTC).
select cron.schedule('year-recap', '0 * * 1 *', 'select public.send_year_recaps()');
