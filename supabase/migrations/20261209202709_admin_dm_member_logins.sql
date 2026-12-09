-- 最終ログインは承認済み管理者のDM一覧でだけ返す。
create schema if not exists kimetomo_dm_private;
revoke all on schema kimetomo_dm_private from public, anon, authenticated;
grant usage on schema kimetomo_dm_private to authenticated;

create function kimetomo_dm_private.member_logins()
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

  -- JSON配列で返し、一覧が1,000人を超えても同じ時点の並び順を保つ。
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', m.user_id,
      'display_name', m.display_name,
      'avatar_path', p.avatar_path,
      'last_sign_in_at', u.last_sign_in_at
    )
    order by case
      when p.gender = 'female' then 1
      when nullif(btrim(p.avatar_path), '') is not null and p.gender is null then 2
      when nullif(btrim(p.avatar_path), '') is not null then 3
      else 4
    end,
    u.last_sign_in_at desc nulls last, m.display_name, m.user_id
  ), '[]'::jsonb)
  into result
  from public.kimetomo_list_members() m
  left join public.kimetomo_user_profiles p on p.user_id = m.user_id
  left join auth.users u on u.id = m.user_id
  where not exists (
    select 1 from public.kimetomo_bans b where b.user_id = m.user_id
  );

  return result;
end;
$$;

create function public.kimetomo_admin_dm_member_logins()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select kimetomo_dm_private.member_logins();
$$;

revoke all on function kimetomo_dm_private.member_logins(),
  public.kimetomo_admin_dm_member_logins() from public, anon, authenticated;
grant execute on function kimetomo_dm_private.member_logins(),
  public.kimetomo_admin_dm_member_logins() to authenticated;
