-- 0032: suggested people (ADR 0043).
--
-- Who the caller might follow, each with the reason the app shows:
--   1. they follow the caller,
--   2. people the caller follows follow them,
--   3. they have watched at least three of the same titles.
--
-- Backward compatible (rule 0): a new function and a new index, nothing else.

-- "Who else has this title": library_items was only indexed by user.
create index if not exists library_items_title_id_idx
  on public.library_items (title_id, user_id);

-- SECURITY INVOKER: it reads only what the caller may read already, so a block
-- hides library rows by itself. `follows` and `profiles` are open to everyone
-- signed in, hence the explicit check below.
create function public.get_suggested_people(p_limit integer default 20)
returns table (
  id            uuid,
  username      text,
  display_name  text,
  avatar_url    text,
  follows_you   boolean,
  mutuals       integer,
  mutual_names  text[],
  shared_titles integer
)
language sql stable set search_path = public
as $$
  with mine as (
    select followee_id as user_id from follows where follower_id = auth.uid()
  ),
  reasons as (
    select f.follower_id as user_id, true as follows_you, null::uuid as via, 0 as shared
      from follows f where f.followee_id = auth.uid()
    union all
    select f.followee_id, false, f.follower_id, 0
      from follows f join mine m on m.user_id = f.follower_id
    union all
    -- Every watched title has a library row (0023); a watchlist is only a plan.
    select theirs.user_id, false, null, count(*)::int
      from library_items own
      join library_items theirs on theirs.title_id = own.title_id
     where own.user_id = auth.uid()
       and own.status <> 'watchlist' and theirs.status <> 'watchlist'
     group by theirs.user_id
    having count(*) >= 3
  ),
  people as (
    select r.user_id,
           bool_or(r.follows_you) as follows_you,
           count(r.via)::int as mutuals,
           (array_agg(r.via order by r.via) filter (where r.via is not null))[1:2] as via,
           sum(r.shared)::int as shared
      from reasons r
     where r.user_id <> auth.uid()
       and r.user_id not in (select user_id from mine)
       and r.user_id not in (select hidden_user_ids())
     group by r.user_id
  )
  select p.id, p.username, p.display_name, p.avatar_url,
         s.follows_you, s.mutuals,
         array(
           select coalesce(nullif(trim(v.display_name), ''), '@' || v.username, 'someone')
             from unnest(s.via) with ordinality n(user_id, o)
             join profiles v on v.id = n.user_id
            order by n.o
         ),
         s.shared
    from people s
    join profiles p on p.id = s.user_id
   -- Without a username there is nothing to recognise them by.
   where p.username is not null
   order by s.follows_you desc, s.mutuals desc, s.shared desc, p.id
   limit least(greatest(p_limit, 1), 50);
$$;

comment on function public.get_suggested_people(integer) is
  'People the caller may want to follow, with why: follows_you, mutuals (and up to two '
  'of their names), shared_titles. Never someone followed already or blocked either way.';

revoke all on function public.get_suggested_people(integer) from public, anon, authenticated;
grant execute on function public.get_suggested_people(integer) to authenticated;
