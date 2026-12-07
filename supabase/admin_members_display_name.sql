-- 管理者のメンバー一覧は最新の表示名も返し、ブラウザからの名前の追加取得を不要にする。
CREATE OR REPLACE FUNCTION public.kimetomo_admin_members()
RETURNS TABLE(user_id uuid, display_name text, is_admin boolean, banned boolean, reason text, login_id text)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.circle_profiles p
    WHERE p.user_id = auth.uid() AND p.is_admin AND p.status = 'approved'
  ) THEN
    RAISE EXCEPTION '管理者だけが使えます';
  END IF;
  RETURN QUERY
    SELECT p.user_id, coalesce(nullif(up.display_name, ''), p.display_name), p.is_admin,
           b.user_id IS NOT NULL, b.reason,
           coalesce(u.raw_user_meta_data->>'username', u.raw_user_meta_data->>'display_name')
    FROM public.circle_profiles p
    JOIN auth.users u ON u.id = p.user_id
    LEFT JOIN public.kimetomo_bans b ON b.user_id = p.user_id
    LEFT JOIN public.kimetomo_user_profiles up ON up.user_id = p.user_id
    WHERE p.status = 'approved' OR b.user_id IS NOT NULL
    ORDER BY (b.user_id IS NOT NULL) DESC, coalesce(nullif(up.display_name, ''), p.display_name), p.user_id;
END;
$function$;
