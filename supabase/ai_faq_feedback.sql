begin;

create table public.kimetomo_ai_faq_feedback (
  vote_id uuid primary key,
  category text not null check (category in (
    'notifications', 'timeline', 'group', 'dm', 'safety', 'profile', 'invite', 'blocked'
  )),
  resolved boolean not null,
  week_start date not null default date_trunc('week', now() at time zone 'Asia/Tokyo')::date
);
create index on public.kimetomo_ai_faq_feedback (week_start);
alter table public.kimetomo_ai_faq_feedback enable row level security;
revoke all on public.kimetomo_ai_faq_feedback from public, anon, authenticated;
grant insert (vote_id, category, resolved), select on public.kimetomo_ai_faq_feedback to authenticated;

create policy ai_feedback_insert on public.kimetomo_ai_faq_feedback
  for insert to authenticated with check (
    (select public.kimetomo_mfa_ok()) and exists (
      select 1 from public.circle_profiles
      where user_id = (select auth.uid()) and status = 'approved'
    )
  );
create policy ai_feedback_admin_read on public.kimetomo_ai_faq_feedback
  for select to authenticated using ((select public.kimetomo_caller_is_admin()));

create function public.kimetomo_submit_ai_feedback(p_vote uuid, p_category text, p_resolved boolean)
returns void language sql security invoker set search_path = '' as $$
  insert into public.kimetomo_ai_faq_feedback (vote_id, category, resolved)
  values (p_vote, p_category, p_resolved)
  on conflict do nothing;
$$;

create function public.kimetomo_weekly_ai_feedback()
returns table (week_start date, category text, resolved_count bigint, unresolved_count bigint)
language sql stable security invoker set search_path = '' as $$
  select f.week_start, f.category, count(*) filter (where f.resolved),
    count(*) filter (where not f.resolved)
  from public.kimetomo_ai_faq_feedback f
  where f.week_start >= date_trunc('week', now() at time zone 'Asia/Tokyo')::date - 49
  group by f.week_start, f.category
  order by f.week_start desc, count(*) filter (where not f.resolved) desc, f.category;
$$;

revoke all on function public.kimetomo_submit_ai_feedback(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.kimetomo_weekly_ai_feedback() from public, anon, authenticated;
grant execute on function public.kimetomo_submit_ai_feedback(uuid, text, boolean) to authenticated;
grant execute on function public.kimetomo_weekly_ai_feedback() to authenticated;

commit;

