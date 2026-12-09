-- Workers AI 用。チャット本文は保存せず、ユーザーIDと時刻だけを短期間保持する。
-- 合計500回/日の上限はCloudflare Durable Object側で原子的に管理する。
-- この公開RPCは個人ごとの上限だけを判定し、特定ユーザーによる全体枠の消費を防ぐ。
create table if not exists public.kimetomo_ai_chat_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);

alter table public.kimetomo_ai_chat_requests enable row level security;
revoke all on public.kimetomo_ai_chat_requests from public, anon, authenticated;

create index if not exists kimetomo_ai_chat_requests_time_idx
  on public.kimetomo_ai_chat_requests (requested_at);
create index if not exists kimetomo_ai_chat_requests_user_time_idx
  on public.kimetomo_ai_chat_requests (user_id, requested_at);

create or replace function public.kimetomo_ai_chat_claim()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  requester uuid := auth.uid();
  requested timestamptz;
  day_start timestamptz;
  daily_total int;
  per_minute int;
begin
  if requester is null then
    return false;
  end if;

  if not exists (
    select 1 from public.circle_profiles
     where user_id = requester and status = 'approved'
  ) then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(169552823, pg_catalog.hashtext(requester::text));
  requested := clock_timestamp();
  day_start := date_trunc('day', requested at time zone 'UTC') at time zone 'UTC';

  delete from public.kimetomo_ai_chat_requests
   where requested_at < requested - interval '25 hours';

  select count(*) filter (where user_id = requester and requested_at >= day_start),
         count(*) filter (where user_id = requester and requested_at > requested - interval '1 minute')
    into daily_total, per_minute
    from public.kimetomo_ai_chat_requests;

  if daily_total >= 100 or per_minute >= 8 then
    return false;
  end if;

  insert into public.kimetomo_ai_chat_requests (user_id, requested_at)
  values (requester, requested);
  return true;
end
$$;

revoke all on function public.kimetomo_ai_chat_claim() from public, anon;
grant execute on function public.kimetomo_ai_chat_claim() to authenticated;
