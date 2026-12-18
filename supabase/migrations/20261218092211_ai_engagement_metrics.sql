-- Aggregate quota-approved AI requests by member and Japan calendar day.
-- No message, response, topic, or session content is recorded.
create table public.kimetomo_ai_usage_days (
  day date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  requests integer not null check (requests > 0),
  primary key (day, user_id)
);
alter table public.kimetomo_ai_usage_days enable row level security;
revoke all on public.kimetomo_ai_usage_days from public, anon, authenticated;

lock table public.kimetomo_ai_chat_requests in share row exclusive mode;
insert into public.kimetomo_ai_usage_days (day, user_id, requests)
select (requested_at at time zone 'Asia/Tokyo')::date, user_id, count(*)::integer
from public.kimetomo_ai_chat_requests
where requested_at >= date_trunc('day', now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo'
group by 1, 2;

create function public.kimetomo_ai_usage_record()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.kimetomo_ai_usage_days (day, user_id, requests)
  values ((new.requested_at at time zone 'Asia/Tokyo')::date, new.user_id, 1)
  on conflict (day, user_id) do update
    set requests = public.kimetomo_ai_usage_days.requests + 1;
  return new;
end;
$$;
revoke all on function public.kimetomo_ai_usage_record() from public, anon, authenticated;
create trigger kimetomo_ai_usage_record after insert on public.kimetomo_ai_chat_requests
for each row execute function public.kimetomo_ai_usage_record();

create function public.kimetomo_admin_ai_usage()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  launch date := date '2026-12-18';
  result jsonb;
begin
  if not exists (select 1 from public.circle_profiles where user_id = auth.uid()
    and status = 'approved' and is_admin) then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  with days as (
    select d::date as day from pg_catalog.generate_series(greatest(today-29, launch)::timestamp, today::timestamp, interval '1 day') d
  ), usage as (
    select * from public.kimetomo_ai_usage_days where day >= greatest(today-29, launch) and day <= today
  ), daily as (
    select days.day, count(usage.user_id) as users, coalesce(sum(usage.requests), 0) as requests
    from days left join usage using (day) group by days.day
  ), per_member as (
    select user_id, count(*) as days30, count(*) filter (where day >= today-6) as days7 from usage group by user_id
  )
  select jsonb_build_object(
    'since', greatest(today-29, launch),
    'daily', coalesce((select jsonb_agg(to_jsonb(daily) order by day desc) from daily), '[]'::jsonb),
    'users7', count(*) filter (where days7 > 0), 'repeat7', count(*) filter (where days7 >= 2),
    'users30', count(*), 'repeat30', count(*) filter (where days30 >= 2)
  ) into result from per_member;
  return result;
end;
$$;
revoke all on function public.kimetomo_admin_ai_usage() from public, anon;
grant execute on function public.kimetomo_admin_ai_usage() to authenticated;

-- Delete expired per-member aggregates daily, independently of new requests.
select cron.schedule('kimetomo-ai-usage-days-cleanup', '10 15 * * *',
  $$delete from public.kimetomo_ai_usage_days where day < (now() at time zone 'Asia/Tokyo')::date - 29$$);
