# キメ友AIチャット

ログイン済みの承認メンバー向けに、Cloudflare Workers AIでキメ友についての質問、使い方、雑談、相談の返事を作ります。メインの会話欄と「使い方・利用規約を聞く」の自由入力は、同じWorkerを使います。QuickchatとTypeSafeへの回答用リクエストはありません。

モデルは `@cf/openai/gpt-oss-20b`。`worker.js`で応答方針、`support.js`で資料の選び方を管理します。公式ガイドと規約を修正したら `python scripts/build_ai_knowledge.py` をリポジトリのルートで実行して `knowledge.js` を更新し、Workerを再配備します。管理者が公開したFAQは、利用者の権限でSupabaseからその都度読み込みます。下書きや会話本文は読み込みません。FAQを取得できない場合は同梱したガイドで回答します。

Quickchatにあった12件の資料は `docs/AI_QUICKCHAT_ARCHIVE_2026-12-09.json` に保存しました。ガイド・規約と照合した補足情報を回答用資料に移しています。この記録は実行時には参照せず、Quickchatの契約・残高にも依存しません。既存のアカウント認証、公開FAQ・未解決報告・参加ルーム検索は引き続きSupabaseを使います。

プロフィールに地域が設定され、ニュースAPIキーがある場合は、メイン会話で地域の見出しを一件取得します。使い方の専用入力（`mode: help`）ではニュースを取得しません。

## 利用上限

- 全メンバー合計でUTC日あたり500回
- 1メンバーあたりUTC日あたり25回、1分あたり8回
- 会話本文はサーバー側へ保存しません。SupabaseにはメンバーIDとリクエスト時刻だけ、Cloudflare Durable Objectには当日の合計回数だけ保存します。
- リクエスト本文とモデルの返答をログに記録しません。
- ログにはモデル名・知識の改訂番号・入力モードだけを記録します。`GET /health`で本番のモデルと改訂番号を確認できます。
- Workers Paidへ加入しても、上記のアプリ側上限は自動で変わりません。上限変更は別途行います。

## ローカル設定

`wrangler.toml` の `SUPABASE_URL` と公開用 `SUPABASE_PUBLISHABLE_KEY` は公開設定です。ニュースAPIキーはファイルやGitに入れず、Cloudflare Worker secret として登録します。

```powershell
cd cloudflare/kimetomo-ai-chat
npx wrangler secret put FREE_NEWS_API_KEY
npm ci
npm test
npm run build
npm run deploy
```

Free News APIのキーが未設定でも雑談・相談は動き、地域ニュースだけを省略します。キーを設定すると、APIへ送るのはプロフィール地域だけです。記事本文や説明文は使わず、記事の見出し・配信元・日付・元記事リンクを表示します。

## Supabaseの利用回数テーブル

`supabase/ai_chat_cloudflare.sql` を対象のSupabaseプロジェクトへ一度適用します。このRPCは認証済みの承認メンバーだけを受け入れ、個人ごとの上限を確認します。全体上限はWorker経由でのみ使えるDurable Objectで管理します。
