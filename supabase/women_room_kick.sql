-- 女性だけの部屋の「部屋から外す」（2026-12-04）
-- 参加申請の行がないメンバーを外すと「見送り」にならず、また申請やAI確認で戻れていた。
-- 行がなければ作って、必ず「見送り」にする。
create or replace function public.kimetomo_admin_room_kick(p_user uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare r uuid := public.kimetomo_women_room_id();
begin
  if not public.kimetomo_caller_is_admin() then raise exception '管理者だけが使えます'; end if;
  if r is null then raise exception '部屋が見つかりません'; end if;
  delete from public.circle_room_members where room_id = r and user_id = p_user;
  insert into public.kimetomo_room_requests (room_id, user_id, status, decided_at, decided_by)
  values (r, p_user, 'rejected', now(), auth.uid())
  on conflict (room_id, user_id) do update set status = 'rejected', decided_at = now(), decided_by = auth.uid();
  update public.kimetomo_room_reports set status = 'done' where room_id = r and target_id = p_user and status = 'open';
end $function$;
