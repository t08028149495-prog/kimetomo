-- プロフィールのAIチャット用。pg_cron が有効な環境で実行する。
-- 質問や回答は保存せず、利用制限に必要なユーザーIDと時刻だけを短期間保持する。
create table if not exists public.kimetomo_ai_faq_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  requested_at timestamptz not null
);
alter table public.kimetomo_ai_faq_requests enable row level security;
revoke all on public.kimetomo_ai_faq_requests from public, anon, authenticated;
grant select, insert on public.kimetomo_ai_faq_requests to service_role;
create index if not exists kimetomo_ai_faq_requests_time_idx
  on public.kimetomo_ai_faq_requests (requested_at);

create or replace function public.kimetomo_ai_faq_claim(p_user uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  requested timestamptz;
  total int;
  mine int;
begin
  perform pg_catalog.pg_advisory_xact_lock(169552823, 3472);
  requested := clock_timestamp();
  select count(*), count(*) filter (where user_id = p_user)
    into total, mine
    from public.kimetomo_ai_faq_requests
   where requested_at > requested - interval '1 minute';
  if total >= 60 or mine >= 8 then
    return false;
  end if;
  insert into public.kimetomo_ai_faq_requests (user_id, requested_at)
  values (p_user, requested);
  return true;
end $$;
revoke all on function public.kimetomo_ai_faq_claim(uuid) from public, anon, authenticated;
grant execute on function public.kimetomo_ai_faq_claim(uuid) to service_role;

select cron.schedule('kimetomo-ai-faq-requests-cleanup', '*/5 * * * *',
  $$delete from public.kimetomo_ai_faq_requests where requested_at < now() - interval '5 minutes'$$);
