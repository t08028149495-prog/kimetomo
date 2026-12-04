-- DMのメンバー一覧は「今の表示名」を返す（2026-12-04）
-- 今までは登録したときの名前を返していたので、名前を変えた人がDMの名前検索で見つからなかった。
create or replace function public.kimetomo_list_members()
returns table(user_id uuid, display_name text)
language sql
stable
security definer
set search_path to ''
as $function$
  select
    p.user_id,
    coalesce(nullif(btrim(u.display_name::text), ''), p.display_name::text)
  from public.circle_profiles p
  left join public.kimetomo_user_profiles u on u.user_id = p.user_id
  where p.status = 'approved'
    and p.user_id <> auth.uid()
    and exists (
      select 1
      from public.circle_profiles me
      where me.user_id = auth.uid()
        and me.status = 'approved'
    )
  order by 2, 1; -- 1000人ずつ分けて読むので、順番を固定する
$function$;
