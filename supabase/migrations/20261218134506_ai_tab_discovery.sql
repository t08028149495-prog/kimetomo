-- An account-level flag prevents repeating the introductory hint. A separate
-- day-level aggregate records navigation and submission without any message text.
create table public.kimetomo_ai_entry_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  has_sent boolean not null default false
);
alter table public.kimetomo_ai_entry_members enable row level security;
revoke all on public.kimetomo_ai_entry_members from public, anon, authenticated;

-- Known AI users have already discovered the feature.
insert into public.kimetomo_ai_entry_members (user_id, has_sent)
select user_id, true
from (
  select user_id from public.kimetomo_ai_usage_days
  union
  select user_id from public.kimetomo_ai_chat_requests
) known;

create table public.kimetomo_ai_entry_days (
  day date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  tab_opened boolean not null default false,
  message_sent boolean not null default false,
  first_message boolean not null default false,
  primary key (day, user_id),
  check (tab_opened or message_sent),
  check (not first_message or message_sent)
);
alter table public.kimetomo_ai_entry_days enable row level security;
revoke all on public.kimetomo_ai_entry_days from public, anon, authenticated;

create function public.kimetomo_ai_intro_available()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.circle_profiles
    where user_id = auth.uid() and status = 'approved'
  ) and not exists (
    select 1 from public.kimetomo_ai_entry_members where user_id = auth.uid()
  ) and not exists (
    select 1 from public.kimetomo_ai_usage_days where user_id = auth.uid()
  );
$$;
revoke all on function public.kimetomo_ai_intro_available() from public, anon;
grant execute on function public.kimetomo_ai_intro_available() to authenticated;

create function public.kimetomo_ai_entry_record(p_account uuid, p_event text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  requester uuid := auth.uid();
  today date := (now() at time zone 'Asia/Tokyo')::date;
  first_send boolean := false;
begin
  if requester is null or p_account is distinct from requester
    or p_event is null or p_event not in ('tab', 'send', 'dismiss')
    or not exists (
      select 1 from public.circle_profiles where user_id = requester and status = 'approved'
    ) then
    return false;
  end if;

  insert into public.kimetomo_ai_entry_members (user_id)
  values (requester)
  on conflict (user_id) do nothing;

  if p_event = 'send' then
    -- A conditional update makes the first submission unique even across devices.
    update public.kimetomo_ai_entry_members
    set has_sent = true
    where user_id = requester and not has_sent
    returning true into first_send;
  end if;

  if p_event <> 'dismiss' then
    insert into public.kimetomo_ai_entry_days (day, user_id, tab_opened, message_sent, first_message)
    values (today, requester, p_event = 'tab', p_event = 'send', coalesce(first_send, false))
    on conflict (day, user_id) do update set
      tab_opened = kimetomo_ai_entry_days.tab_opened or excluded.tab_opened,
      message_sent = kimetomo_ai_entry_days.message_sent or excluded.message_sent,
      first_message = kimetomo_ai_entry_days.first_message or excluded.first_message
    where (excluded.tab_opened and not kimetomo_ai_entry_days.tab_opened)
       or (excluded.message_sent and not kimetomo_ai_entry_days.message_sent)
       or (excluded.first_message and not kimetomo_ai_entry_days.first_message);
  end if;
  return true;
end;
$$;
revoke all on function public.kimetomo_ai_entry_record(uuid, text) from public, anon;
grant execute on function public.kimetomo_ai_entry_record(uuid, text) to authenticated;

-- Preserve the quota-based statistics and add unique tab/message users.
create or replace function public.kimetomo_admin_ai_usage()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  launch date := date '2026-12-18';
  entry_launch date := date '2026-12-18';
  result jsonb;
begin
  if not exists (select 1 from public.circle_profiles where user_id = auth.uid()
    and status = 'approved' and is_admin) then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  with days as (
    select d::date as day
    from pg_catalog.generate_series(greatest(today-29, launch)::timestamp, today::timestamp, interval '1 day') d
  ), usage as (
    select * from public.kimetomo_ai_usage_days where day >= greatest(today-29, launch) and day <= today
  ), entry as (
    select * from public.kimetomo_ai_entry_days where day >= greatest(today-29, entry_launch) and day <= today
  ), usage_daily as (
    select day, count(*) as users, sum(requests) as requests from usage group by day
  ), entry_daily as (
    select day,
      count(*) filter (where tab_opened) as tab_users,
      count(*) filter (where message_sent) as message_users,
      count(*) filter (where first_message) as first_users,
      count(*) filter (where tab_opened and message_sent) as tab_message_users
    from entry group by day
  ), daily as (
    select days.day, coalesce(u.users, 0) as users, coalesce(u.requests, 0) as requests,
      coalesce(e.tab_users, 0) as tab_users, coalesce(e.message_users, 0) as message_users,
      coalesce(e.first_users, 0) as first_users, coalesce(e.tab_message_users, 0) as tab_message_users
    from days left join usage_daily u using (day) left join entry_daily e using (day)
  ), per_member as (
    select user_id, count(*) as days30, count(*) filter (where day >= today-6) as days7
    from usage group by user_id
  ), entry_per_member as (
    select user_id,
      bool_or(tab_opened) as tab30,
      bool_or(tab_opened and day >= today-6) as tab7,
      count(*) filter (where message_sent) as send_days30,
      count(*) filter (where message_sent and day >= today-6) as send_days7,
      bool_or(first_message) as first30,
      bool_or(first_message and day >= today-6) as first7
    from entry group by user_id
  ), quota_totals as (
    select count(*) filter (where days7 > 0) as users7,
      count(*) filter (where days7 >= 2) as repeat7,
      count(*) as users30, count(*) filter (where days30 >= 2) as repeat30
    from per_member
  ), entry_totals as (
    select count(*) filter (where tab7) as tab7, count(*) filter (where tab30) as tab30,
      count(*) filter (where send_days7 > 0) as send7, count(*) filter (where send_days30 > 0) as send30,
      count(*) filter (where first7) as first7, count(*) filter (where first30) as first30,
      count(*) filter (where send_days7 >= 2) as repeat_send7,
      count(*) filter (where send_days30 >= 2) as repeat_send30
    from entry_per_member
  )
  select jsonb_build_object(
    'since', greatest(today-29, launch),
    'entry_since', greatest(today-29, entry_launch),
    'daily', coalesce((select jsonb_agg(to_jsonb(daily) order by day desc) from daily), '[]'::jsonb)
  ) || to_jsonb(quota_totals) || to_jsonb(entry_totals) into result
  from quota_totals cross join entry_totals;
  return result;
end;
$$;
revoke all on function public.kimetomo_admin_ai_usage() from public, anon;
grant execute on function public.kimetomo_admin_ai_usage() to authenticated;

select cron.schedule('kimetomo-ai-entry-days-cleanup', '11 15 * * *',
  $$delete from public.kimetomo_ai_entry_days where day < (now() at time zone 'Asia/Tokyo')::date - 29$$);
