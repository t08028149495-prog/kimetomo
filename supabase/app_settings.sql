-- アプリ全体で使う設定テーブル（固定お知らせ、応援リンクなど）
-- 何度実行しても大丈夫です。

create table if not exists public.kimetomo_app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.kimetomo_app_settings enable row level security;
drop policy if exists "settings read" on public.kimetomo_app_settings;
create policy "settings read" on public.kimetomo_app_settings
  for select to authenticated using (true);
revoke insert, update, delete on public.kimetomo_app_settings from anon, authenticated;
