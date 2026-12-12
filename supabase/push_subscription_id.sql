-- キメ友SNS: 既存のプッシュ購読テーブルに配信用IDを追加する
-- send-push は購読を id で指定し、期限切れ購読の削除と再送に使う。
-- endpoint 主キーで作られた既存テーブルの登録を残したまま列を補う。

alter table public.kimetomo_push_subscriptions
  add column if not exists id bigint generated always as identity;

-- 途中まで列だけ追加されていた場合も、既存行にIDを付ける。
update public.kimetomo_push_subscriptions
   set id = default
 where id is null;

-- endpoint の主キーはそのままに、id による検索も一意にする。
create unique index if not exists kimetomo_push_subscriptions_id_idx
  on public.kimetomo_push_subscriptions (id);
