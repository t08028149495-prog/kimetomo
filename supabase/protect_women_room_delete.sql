-- 本番 RPC の権限・確認・既存の削除順を維持し、保護対象を追加する。
CREATE OR REPLACE FUNCTION public.kimetomo_admin_delete_room(p_room uuid, p_confirm_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_name text;
  v_women_only boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ログインが必要です';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.circle_profiles p
    WHERE p.user_id = auth.uid()
      AND p.is_admin = true
      AND p.status = 'approved'
  ) THEN
    RAISE EXCEPTION '管理者権限がありません';
  END IF;

  SELECT r.name, r.women_only INTO v_name, v_women_only
  FROM public.circle_rooms r
  WHERE r.id = p_room
  FOR UPDATE;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'ルームが見つかりません';
  END IF;

  IF v_name = 'みんなのチャット' THEN
    RAISE EXCEPTION 'みんなのチャットは削除できません';
  END IF;

  IF v_women_only THEN
    RAISE EXCEPTION '女性だけの部屋は削除できません';
  END IF;

  IF p_confirm_name IS DISTINCT FROM v_name THEN
    RAISE EXCEPTION '確認用ルーム名が一致しません';
  END IF;

  DELETE FROM public.circle_messages WHERE room_id = p_room;
  DELETE FROM public.circle_media WHERE room_id = p_room;
  DELETE FROM public.circle_room_members WHERE room_id = p_room;
  DELETE FROM public.circle_rooms WHERE id = p_room;
END;
$function$;
