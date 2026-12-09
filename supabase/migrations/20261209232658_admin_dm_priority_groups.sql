-- 管理者のDM一覧は、直近72時間にログインしたメンバーだけを条件別に優先する。
create or replace function kimetomo_dm_private.member_logins()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not coalesce(public.kimetomo_caller_is_admin(), false) then
    raise exception '管理者のみ実行できます' using errcode = '42501';
  end if;

  -- 性別やグループ番号は返さず、画面を開いている間の並べ替えに必要な優先フラグだけを返す。
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', m.user_id,
      'display_name', m.display_name,
      'avatar_path', p.avatar_path,
      'last_sign_in_at', u.last_sign_in_at,
      'prioritized', rank.priority < 4
    )
    order by rank.priority, u.last_sign_in_at desc nulls last, m.display_name, m.user_id
  ), '[]'::jsonb)
  into result
  from public.kimetomo_list_members() m
  left join public.kimetomo_user_profiles p on p.user_id = m.user_id
  left join auth.users u on u.id = m.user_id
  cross join lateral (values (case
    when u.last_sign_in_at is null or u.last_sign_in_at <= now() - interval '72 hours' then 4
    when p.gender = 'female' and nullif(btrim(p.avatar_path), '') is not null then 1
    when p.gender = 'female' then 2
    when p.gender is null and nullif(btrim(p.avatar_path), '') is not null then 3
    else 4
  end)) rank(priority)
  where not exists (
    select 1 from public.kimetomo_bans b where b.user_id = m.user_id
  );

  return result;
end;
$$;
