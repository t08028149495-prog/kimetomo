-- DMの一覧に必要な情報をまとめて返す。既存の承認・BAN判定とプロフィールのRLSを使う。
create function public.kimetomo_dm_members()
returns table(user_id uuid, display_name text, avatar_path text)
language sql stable security invoker set search_path = ''
as $$
  select m.user_id, m.display_name, p.avatar_path
  from public.kimetomo_list_members() m
  left join public.kimetomo_user_profiles p on p.user_id = m.user_id
  where not exists (
    select 1 from public.kimetomo_banned_member_ids() b where b.user_id = m.user_id
  )
  order by m.display_name, m.user_id;
$$;

revoke all on function public.kimetomo_dm_members() from public, anon;
grant execute on function public.kimetomo_dm_members() to authenticated;
