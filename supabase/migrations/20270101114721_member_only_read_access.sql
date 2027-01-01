-- SNS のテーブルとビューは会員用。登録・ログインの RPC は引き続き利用できる。
revoke select on all tables in schema public from anon;

-- 匿名サインインには authenticated ロールが付くため、通常の会員と区別する。
create or replace function public.kimetomo_pre_request()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.jwt() ->> 'is_anonymous' = 'true' then
    raise exception '会員登録してログインしてください' using errcode = '42501';
  end if;
  if not public.kimetomo_mfa_ok() then
    raise exception '2段階認証の確認コードを入力してください' using errcode = '42501';
  end if;
end $$;
