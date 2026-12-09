-- Remove the retired feature request board and its persisted data.

delete from public.kimetomo_bell_notifications
where kind in ('request_new', 'request_done');

delete from public.kimetomo_app_settings
where key = 'requests_open';

delete from public.kimetomo_flagged
where table_name = 'kimetomo_feature_requests';

update public.kimetomo_push_prefs
set off_kinds = array_remove(array_remove(off_kinds, 'request_new'), 'request_done'),
    updated_at = now()
where off_kinds && array['request_new', 'request_done'];

drop trigger if exists kimetomo_request_to_timeline on public.kimetomo_feature_requests;

drop function if exists public.kimetomo_admin_update_request(bigint, text, text);
drop function if exists public.kimetomo_create_request(text, text);
drop function if exists public.kimetomo_delete_request(bigint);
drop function if exists public.kimetomo_list_requests();
drop function if exists public.kimetomo_toggle_request_vote(bigint);
drop function if exists public.kimetomo_vote_request(bigint, smallint);
drop function if exists public.kimetomo_request_to_timeline();
drop function if exists public.kimetomo_request_status_label(text);
drop function if exists public.kimetomo_req_admin();
drop function if exists public.kimetomo_req_member();
drop function if exists public.kimetomo_setting(text, text);

drop table if exists public.kimetomo_request_votes;
drop table if exists public.kimetomo_feature_requests;

alter table public.kimetomo_bell_notifications
  drop constraint if exists kimetomo_bell_notifications_kind_check;
alter table public.kimetomo_bell_notifications
  add constraint kimetomo_bell_notifications_kind_check
  check (kind in ('admin_notice', 'chat', 'chat_reply', 'comment', 'dm', 'image_post', 'reply', 'reaction'))
  not valid;

create or replace function public.kimetomo_set_push_off(p_kinds text[])
returns text[]
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  kinds text[];
begin
  if me is null then raise exception 'not signed in'; end if;
  select coalesce(array_agg(distinct k order by k), '{}') into kinds
    from unnest(coalesce(p_kinds, '{}')) as k
   where k in ('chat', 'chat_reply', 'dm', 'image_post', 'comment', 'reply', 'reaction', 'admin_notice');
  insert into public.kimetomo_push_prefs (user_id, off_kinds, updated_at)
  values (me, kinds, now())
  on conflict (user_id) do update set off_kinds = excluded.off_kinds, updated_at = now();
  return kinds;
end $$;
revoke all on function public.kimetomo_set_push_off(text[]) from public, anon;
grant execute on function public.kimetomo_set_push_off(text[]) to authenticated;

drop function if exists public.kimetomo_admin_stats();
create function public.kimetomo_admin_stats()
returns table (
  members bigint,
  posts_today bigint,
  chats_today bigint,
  comments_today bigint,
  new_members_week bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
begin
  if not public.kimetomo_caller_is_admin() then raise exception '管理者だけが使えます'; end if;
  return query select
    (select count(*) from public.circle_profiles where status = 'approved'),
    (select count(*) from public.kimetomo_timeline_posts where created_at >= day_start),
    (select count(*) from public.circle_messages where created_at >= day_start),
    (select count(*) from public.kimetomo_timeline_comments where created_at >= day_start),
    (select count(*) from auth.users u join public.circle_profiles p on p.user_id = u.id
      where u.created_at >= now() - interval '7 days' and p.status = 'approved');
end $$;
revoke all on function public.kimetomo_admin_stats() from public, anon;
grant execute on function public.kimetomo_admin_stats() to authenticated;

create or replace function public.kimetomo_admin_set_setting(p_key text, p_value text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  j jsonb;
begin
  if not exists (
    select 1 from public.circle_profiles
    where user_id = auth.uid() and is_admin and status = 'approved'
  ) then
    raise exception '管理者だけが使えます';
  end if;
  if p_key not in ('support_paypay_url', 'pinned_notice', 'master_rules') then
    raise exception 'この設定は変更できません';
  end if;
  if p_key = 'support_paypay_url' and coalesce(p_value, '') <> ''
     and p_value !~ '^https://([a-z0-9-]+\.)*paypay\.ne\.jp/' then
    raise exception 'PayPayのリンク（https://…paypay.ne.jp/…）を入れてください';
  end if;
  if p_key = 'pinned_notice' and char_length(coalesce(p_value, '')) > 300 then
    raise exception 'お知らせは300文字までにしてください';
  end if;
  if p_key = 'master_rules' then
    begin
      j := p_value::jsonb;
    exception when others then
      raise exception '数字を入れてください';
    end;
    if (j->>'score') !~ '^\d{1,4}$'
       or (j->>'days') !~ '^[1-7]$'
       or (j->>'comments') !~ '^\d{1,3}$' then
      raise exception '点数は0〜9999、日数は1〜7、コメントは0〜999で入れてください';
    end if;
    p_value := jsonb_build_object(
      'score', (j->>'score')::int,
      'days', (j->>'days')::int,
      'comments', (j->>'comments')::int
    )::text;
  end if;
  insert into public.kimetomo_app_settings (key, value, updated_at)
  values (p_key, coalesce(p_value, ''), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
revoke all on function public.kimetomo_admin_set_setting(text, text) from public, anon;
grant execute on function public.kimetomo_admin_set_setting(text, text) to authenticated;

notify pgrst, 'reload schema';
