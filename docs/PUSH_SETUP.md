# キメ友SNS Push通知 設定手順

## 1. 表を作る（Supabase）
1. Codespaces で `code supabase/push_setup.sql` を実行し、開いたファイルの中身をすべてコピー
2. Supabase → **SQL Editor** → New query に貼り付けて **Run**
3. `Success. No rows returned` と出ればOK

## 2. Edge Function を作る（Supabase）
1. Codespaces で `code supabase/functions/send-push/index.ts` を実行し、中身をすべてコピー
2. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**
3. 関数名を `send-push` にして、中身を貼り付けて **Deploy**

`send-push` の JWT 検証は関数内で行います。Edge Function の **Verify JWT** はオフに設定します。通常の Webhook と再試行は、それぞれ別の共有キーで認証します。

## 3. 秘密の値を登録（Supabase）
Supabase → **Edge Functions** → **Secrets** に 4 つ追加：

| 名前 | 値 |
|---|---|
| `VAPID_PUBLIC_KEY` | `vapid-public.js` の `"` と `"` の間の文字列 |
| `VAPID_PRIVATE_KEY` | `.secrets/` に保存した秘密鍵 |
| `VAPID_SUBJECT` | `mailto:自分のメールアドレス` |
| `WEBHOOK_SECRET` | Codespaces で `openssl rand -hex 24` を実行して出た文字列 |

`WEBHOOK_SECRET` の値は 4 でも使うので、パスワードアプリに保存しておく。

## 4. Webhook を作る（Supabase）
通知の対象は「グループチャット」「個人チャット」「自分の投稿へのコメント」「自分のコメントへの返信」の 4 つだけ。
先に `supabase/bell_setup.sql` を SQL Editor で実行しておく。

Supabase → **Integrations** → **Database Webhooks** → **Create webhook** を 1 つだけ作る：
- Name: `push-bell`
- Table: `kimetomo_bell_notifications`
- Events: Insert
- Type: Supabase Edge Functions → `send-push`
- HTTP Headers: `x-webhook-secret` に `WEBHOOK_SECRET` の値

## 5. 動作確認

1. 通知を受け取りたい端末でキメ友SNSを開き、プロフィールで通知をオンにします。
2. 「この端末にテスト通知」を押し、端末の通知を確認します。

通常の通知が一時的に送れなかった場合は Cloudflare Queues で再試行します。構成は [Workerの運用手順](../cloudflare/kimetomo-ai-chat/README.md) を参照してください。
