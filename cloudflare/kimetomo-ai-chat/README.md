# キメ友AIチャット

ログイン済みの承認メンバー向けに、Cloudflare Workers AI で雑談・相談の返事を作ります。プロフィールに地域が設定され、ニュースAPIキーがある場合は、メッセージごとに地域の見出しを一件取得します。

## 利用上限

- 全メンバー合計でUTC日あたり50回
- 1メンバーあたりUTC日あたり25回、1分あたり8回
- 会話本文はサーバー側へ保存しません。SupabaseにはメンバーIDとリクエスト時刻だけ、Cloudflare Durable Objectには当日の合計回数だけ保存します。
- リクエスト本文とモデルの返答をログに記録しません。

## ローカル設定

`wrangler.toml` の `SUPABASE_URL` と公開用 `SUPABASE_PUBLISHABLE_KEY` は公開設定です。ニュースAPIキーはファイルやGitに入れず、Cloudflare Worker secret として登録します。

```powershell
cd cloudflare/kimetomo-ai-chat
npx wrangler secret put FREE_NEWS_API_KEY
npx wrangler deploy
```

Free News APIのキーが未設定でも雑談・相談は動き、地域ニュースだけを省略します。キーを設定すると、APIへ送るのはプロフィール地域だけです。記事本文や説明文は使わず、記事の見出し・配信元・日付・元記事リンクを表示します。

## Supabaseの利用回数テーブル

`supabase/ai_chat_cloudflare.sql` を対象のSupabaseプロジェクトへ一度適用します。このRPCは認証済みの承認メンバーだけを受け入れ、個人ごとの上限を確認します。全体上限はWorker経由でのみ使えるDurable Objectで管理します。
