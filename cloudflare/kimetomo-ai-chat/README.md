# キメ友AIチャット

ログイン済みの承認メンバー向けに、Cloudflare Workers AIでキメ友についての質問、使い方、雑談、相談の返事を作ります。使い方や利用規約についても、メインのチャット欄から質問できます。QuickchatとTypeSafeへの回答用リクエストはありません。

普段の返答は `@cf/openai/gpt-oss-20b` を使います。複数の条件を整理する相談や練習の振り返りは `@cf/openai/gpt-oss-120b` を使い、応答前の失敗時は20Bに切り替えます。明確な雑談ではFAQの取得を省きます。`worker.js`で応答方針、`support.js`で資料の選び方を管理します。公式ガイドと規約を修正したら `python scripts/build_ai_knowledge.py` をリポジトリのルートで実行して `knowledge.js` を更新し、Workerを再配備します。管理者が公開したFAQは、利用者の権限でSupabaseからその都度読み込みます。下書きや会話本文は読み込みません。FAQを取得できない場合は同梱したガイドで回答します。

Quickchatにあった12件の資料は `docs/AI_QUICKCHAT_ARCHIVE_2026-12-09.json` に保存しました。ガイド・規約と照合した補足情報を回答用資料に移しています。この記録は実行時には参照せず、Quickchatの契約・残高にも依存しません。既存のアカウント認証、公開FAQ・未解決報告・参加ルーム検索は引き続きSupabaseを使います。

「調べて」と頼まれた一般知識はWikipediaの記事を探し、質問にあった地域の天気は気象庁の公開予報から確認します。大阪のイベントは大阪観光局の一覧を案内します。Wikipediaに送るのは質問から取り出した検索語だけです。

キメ友の使い方や規約について、手元の資料で答えが見つからない場合は、AI Searchの `kimetomo-public-help` を検索します。検索に使うのはAIが作る短い検索語です。検索対象は公開ガイドと規約です。検索で根拠が見つからない場合はガイドと問い合わせ先を案内します。

本番Workerは15分おきに公開ガイドと規約を読み、内容が変わったときに版番号付きでAI Searchに登録します。両方の資料を実際に検索できた時点で、その版を回答用の資料と検索先にそろえて適用します。途中の失敗や索引の待ち時間は直前の版を使います。公開FAQは既存どおりSupabaseから取得します。`GET /health` の `knowledgeSource` で同梱版か同期済みかを確認できます。古い検索資料は復旧用に残るため、蓄積したら現行版と同梱版を確認して整理してください。

「通知が来ない」「DMの受信設定はどこ？」などには、返事の下に設定へのリンクを出します。通知の許可と登録は端末で確認し、その状態を外部へ送りません。

## 日本語の回答比較

GitHub Actionsの **Kimetomo AI checks** でテストとビルドを行います。**Run workflow** の **compare_models** を選ぶと、日本語の架空質問20件を `gpt-oss-20b` と `gpt-oss-120b` に送り、回答・正誤の目安・所要時間・推定料金を比較できます。ライブ比較をActionsから実行するには、対象アカウントのWorkers AI推論を許可したトークンをリポジトリのActions secret `CLOUDFLARE_EVAL_TOKEN` に設定します。語句による判定は参考値です。採用判断では回答も読んで確認してください。

## 利用上限

- 全メンバー合計でUTC日あたり500回
- 1メンバーあたりUTC日あたり100回、1分あたり8回
- 通常の会話本文はサーバー側へ保存しません。利用上限の確認には、SupabaseでメンバーIDとリクエスト時刻、Cloudflare Durable Objectで当日の合計回数を使います。
- リクエスト本文とモデルの返答をログに記録しません。
- 応答のログにはモデル名、知識の改訂番号、入力モード、最初の文字が出るまでの時間、生成時間を記録します。`GET /health`で本番のモデルと改訂番号を確認できます。
- Workers Paidへ加入しても、上記のアプリ側上限は自動で変わりません。上限変更は別途行います。

## チャットで解決しなかった質問をFAQに反映する

利用者が「回答の改善に協力する」から質問を書き直して送ると、管理画面の「チャットから届いた質問」に表示されます。会話履歴と利用者IDは候補に含めません。受付は1アカウント1日3件までです。確認待ちの質問は、空白と英字の大小文字をそろえて重複を除きます。

管理者が質問と回答を確認して公開すると、Workerは次回の会話からそのFAQを参照できます。公開済みの質問と同じ表記で公開すると、その回答を更新します。公開または破棄すると、届いた質問は削除されます。先に `supabase/ai_faq_review.sql` の設置を確認し、`supabase/ai_faq_suggestions.sql` を適用します。

## ローカル設定

`wrangler.toml` の `SUPABASE_URL` と公開用 `SUPABASE_PUBLISHABLE_KEY` は公開設定です。

```powershell
cd cloudflare/kimetomo-ai-chat
npm ci
npm test
npm run build
npm run deploy
```

公開情報の取得に課金制の検索サービスやキーは不要です。Wikipediaの検索語を作るときはAIを1回だけ呼び、検索結果はコードで整えます。天気・イベントの案内はAIを呼びません。公開データを取得できない場合は、そのことを伝えます。

## Supabaseの利用回数テーブル

`supabase/ai_chat_cloudflare.sql` を対象のSupabaseプロジェクトへ一度適用します。このRPCは認証済みの承認メンバーだけを受け入れ、個人ごとの上限を確認します。全体上限はWorker経由でのみ使えるDurable Objectで管理します。

## 通知の再試行とメールの予備経路

Supabase に `kimetomo_member_convenience` マイグレーションを適用します。Supabase Vault の `kimetomo_delivery_bridge` と Worker のシークレット `DELIVERY_KEY` には同じ64桁の16進数を登録します。キュー `kimetomo-push-retry` の送信元と処理担当はこの Worker です。キューにはベル通知と購読のIDを入れます。

Cloudflare Email Sending で `delivery.kimetomo.com` を設定し、DNS の状態が準備完了であることを確認します。このドメインの Email preview はオフにします。Worker の `EMAIL` バインディングでは `noreply@delivery.kimetomo.com` を使います。Supabase の `kimetomo-email` は、招待とパスワード関連メールで Resend が 429 を返した場合にこの経路を使います。
