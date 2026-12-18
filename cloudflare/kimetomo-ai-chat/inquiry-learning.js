import { learningTopic } from './learning.js';
import { quickConversation, summaryRequested, writingRequested } from './conversation.js';

const DAY = 86400_000;
const RETENTION_DAYS = 28;

// Queries are maintained here and contain only public guide terminology.
const helpQueries = {
  notifications: 'スマホ プッシュ通知 通知が届かない 通知オン オフ 通知する内容',
  install: 'ホーム画面に追加 アプリ インストール',
  profile: 'プロフィール 編集 表示名 自己紹介 アイコン',
  messages: '個人チャット DM 送り方 受信設定 ピン留め',
  timeline: 'タイムライン 投稿方法 編集 削除 アンケート',
  groups: 'グループチャット ルーム 参加 メッセージ 返信',
  invites: '友達を招待 招待リンク 作成 期限',
  photos: 'タイムライン DM 写真 画像 添付 アイコン',
  safety: '安心の設定 ブロック ミュート 解除',
  history: 'キメ友AI 会話 履歴 保存 再開 削除',
  login: 'ログイン ユーザー名 パスワード忘れた 再設定 メール 二段階認証',
  account: '新しく登録 アカウント 退会 削除',
  rules: 'キメ友SNS 利用規約 使い方 ルール',
};

const extraHelpTopics = {
  notifications: /(?:通知|お知らせ).{0,16}(?:どこ|見る|確認|受け取|設定)|(?:スマホ|端末).{0,12}通知/u,
  groups: /(?:グループ|ルーム).{0,20}(?:参加|入り方|使い方|作り方|送る|送信|返信|退室|退出)/u,
  invites: /(?:友達を招待|招待リンク|招待コード).{0,20}(?:作|送|取得|期限|回数|使|どこ|有効)/u,
  photos: /(?:タイムライン|DM|個人チャット).{0,20}(?:写真|画像).{0,12}(?:添付|送|投稿|載せ)|(?:写真|画像).{0,15}(?:タイムライン|DM|個人チャット)/iu,
  safety: /(?:ブロック|ミュート).{0,15}(?:する方法|仕方|解除|設定|どこ|できる)/u,
  history: /(?:AI|会話).{0,12}(?:履歴|再開|メモ).{0,16}(?:保存|見る|消|削除|どこ|使|残|開)/iu,
  login: /(?:ログイン).{0,15}(?:できな|入れな|方法|名前)|パスワード.{0,10}(?:忘れ|再設定|リセット)|二段階認証.{0,12}(?:設定|できな|解除)/u,
  account: /(?:アカウント|新規登録).{0,16}(?:作り方|登録方法|削除|退会)|(?:退会|登録).{0,12}(?:方法|やり方|したい|できる)/u,
  rules: /(?:キメ友.{0,8}(?:規約|ルール)|利用規約).{0,16}(?:教え|どこ|内容|禁止|見)/u,
};

const helpCategories = new Set(Object.keys(helpQueries).map(topic => 'help:' + topic));
const categories = new Set(['conversation', 'question', 'writing', 'summary', 'practice', 'memory', 'screenshot', 'help', ...helpCategories]);
const formatCategories = new Set(['conversation', 'question', 'writing', 'help', ...helpCategories]);
const formats = {
  short: {
    pattern: /(?:短く|簡潔に|要点だけ|結論だけ|一言で)(?:して|答えて|教えて|説明して|まとめて|書いて|お願い|ください|ほしい|でいい|でお願いします)*(?:ね)?[。！!？?]*$/u,
    prompt: '今回の希望に合う範囲で、要点を先に簡潔に答え、必要な情報は省かないでください。',
  },
  detailed: {
    pattern: /(?:詳しく|具体的に|丁寧に説明|もう少し説明|もっと説明)(?:して|教えて|答えて|書いて|ください|ほしい|お願い)*(?:ね)?[。！!？?]*$/u,
    prompt: '今回の希望に合う範囲で、答えの理由や必要な背景も具体的に補ってください。',
  },
  steps: {
    pattern: /(?:手順|やり方|操作方法)(?:を|で)?(?:順番に|一つずつ)?(?:説明して|教えて|知りたい|お願い|ください|示して)[。！!？?]*$|(?:どこを|何を)(?:押せば|タップすれば|選べば|クリックすれば)(?:いい|良い)(?:の|ですか)?[。！!？?]*$/u,
    prompt: '操作や方法を聞かれたら、画面の項目名などを使い、すぐ試せる手順を順番に示してください。',
  },
  example: {
    pattern: /(?:具体例|例文|例)(?:を|も|で)(?:出して|挙げて|教えて|見せて|示して|説明して|ほしい|ください|お願い)[。！!？?]*$/u,
    prompt: '例が役立つ質問では、今回の内容に合う具体例を一つ添えてください。',
  },
};
const outcomes = new Set(['answered', 'searched', 'search_missed', 'prefetched', 'prefetch_missed', 'failed']);
const unresolved = /^(?:(?:まだ|よく|それでも)\s*)?(?:わからない|分からない|わかりません|分かりません|解決しない|解決しません|できない|できません|うまくいかない)(?:です|よ)?[。！!？?]*$/u;
const understood = /^(?:ありがとう(?:ございます)?[、。！!\s]*)?(?:よく)?(?:わかりやすかった|分かりやすかった|わかった|分かった|理解できた|解決した|解決しました|できました)(?:です|よ)?[。！!]*$/u;
const followUpPrefix = /^(?:(?:それを|(?:さっき|今)の(?:説明|回答|返事)を)\s*)?(?:もう少し|もっと|もう一度)?\s*$/u;

function helpCategory(message) {
  const text = message.normalize('NFKC');
  const matches = new Set(Object.entries(extraHelpTopics).filter(([, pattern]) => pattern.test(text)).map(([topic]) => topic));
  const existing = learningTopic(text, {});
  if (existing) matches.add(existing);
  return matches.size === 1 ? 'help:' + [...matches][0] : undefined;
}

function requestedFormat(message) {
  const matches = Object.entries(formats).flatMap(([format, { pattern }]) => {
    const match = message.match(pattern);
    return match ? [{ format, start: match.index }] : [];
  });
  return matches.length === 1 ? matches[0] : undefined;
}

function basicCategory(text, context) {
  if (context.writing) return 'writing';
  if (context.useGuide) {
    const topic = helpCategory(text);
    if (topic) return topic;
    if (context.helpMode || /キメ友(?:SNS|AI)?(?:の|で|について)|(?:使い方ガイド|利用規約)/iu.test(text)) return 'help';
  }
  return !context.quick && /[?？]|(?:教えて|知りたい|調べて|なぜ|どうすれば|説明して|とは)/u.test(text) ? 'question' : 'conversation';
}

function previousTopic(history) {
  const last = history.at(-1);
  const earlier = history.slice(0, -1);
  const writing = writingRequested(last.user, earlier);
  if (!writing && earlier.length && summaryRequested(last.user)) return 'summary';
  const quick = quickConversation(last.user, earlier, false);
  return basicCategory(last.user.normalize('NFKC'), { writing, quick, useGuide: !quick && !writing });
}

function replyFormat(answer) {
  const text = (answer || '').trim();
  if ((text.match(/(?:^|\n)\s*(?:[0-9０-９]+[.．、)）]|[-・]\s)/gu) || []).length >= 2) return 'steps';
  if (/(?:たとえば|例えば|具体例[：:]|例文[：:])/u.test(text)) return 'example';
  if (text.length >= 260) return 'detailed';
  if (text.length >= 20 && text.length <= 140) return 'short';
}

function usableFormat(category, format) {
  return formatCategories.has(category) && Object.hasOwn(formats, format)
    && (category !== 'writing' || format === 'short' || format === 'detailed');
}

export function classifyInquiry(message, context) {
  if (context.screenshot) return { category: 'screenshot' };
  if (context.saveContinuation) return { category: 'memory' };
  if (context.practice) return { category: 'practice' };
  if (context.summary) return { category: 'summary' };

  const text = message.normalize('NFKC').trim();
  const requested = requestedFormat(text);
  let format = requested?.format;
  let category = basicCategory(text, context);
  let formatCategory, clarification = false;
  if (!context.continuation && context.history?.length && text.length <= 40) {
    const previous = previousTopic(context.history);
    const onlyFormat = requested && followUpPrefix.test(text.slice(0, requested.start));
    const helpFollowUp = helpCategories.has(previous) || previous === 'help';
    // Only a format request or explicit reaction to the last answer can inherit its topic.
    if ((category === 'question' || category === 'conversation' || category === 'help') && (onlyFormat || (helpFollowUp && unresolved.test(text)))) {
      category = previous;
      clarification = helpFollowUp && (format === 'steps' || unresolved.test(text));
      if (clarification) format ??= 'steps';
    } else if (category === previous && helpFollowUp && /^(?:まだ|それでも|もう一度)/u.test(text)) {
      clarification = true;
    } else if (!format && understood.test(text)) {
      const helpful = replyFormat(context.history.at(-1).assistant);
      if (usableFormat(previous, helpful)) {
        format = helpful;
        formatCategory = previous;
      }
    }
  }
  return {
    category,
    ...(usableFormat(formatCategory ?? category, format) ? { format, ...(formatCategory ? { formatCategory } : {}) } : {}),
    ...(clarification ? { clarification: true } : {}),
  };
}

export function guideQuery(category) {
  return helpCategories.has(category) ? helpQueries[category.slice(5)] : undefined;
}

export function learnedFormatPrompt(format) {
  return Object.hasOwn(formats, format) ? '\nこれまでの同じ種類の質問で多かった説明の希望を参考にしてください。' + formats[format].prompt : '';
}

function shouldSearchFirst(rows) {
  const found = rows.filter(({ outcome }) => outcome === 'searched' || outcome === 'prefetched').length;
  const missed = rows.filter(({ outcome }) => outcome === 'search_missed' || outcome === 'prefetch_missed').length;
  return found > missed && found * 3 >= rows.length;
}

export class InquiryLearning {
  constructor(storage) {
    this.storage = storage;
    this.sql = storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS inquiry_learning_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        day INTEGER NOT NULL,
        category TEXT NOT NULL,
        revision TEXT NOT NULL,
        outcome TEXT
      );
      CREATE INDEX IF NOT EXISTS inquiry_learning_recent ON inquiry_learning_events (category, revision, id);
      CREATE INDEX IF NOT EXISTS inquiry_learning_days ON inquiry_learning_events (day);
      CREATE TABLE IF NOT EXISTS inquiry_learning_formats (
        category TEXT NOT NULL,
        voter TEXT NOT NULL,
        format TEXT NOT NULL,
        day INTEGER NOT NULL,
        PRIMARY KEY (category, voter)
      );
    `);
  }

  observe(inquiry, revision, voter, now = Date.now()) {
    if (!categories.has(inquiry?.category)) return;
    const { category, format } = inquiry;
    const formatCategory = inquiry.formatCategory ?? category;
    const day = Math.floor(now / DAY);
    const since = day - RETENTION_DAYS + 1;
    return this.storage.transactionSync(() => {
      // Store only enumerated categories and outcomes, never the conversation.
      if (usableFormat(formatCategory, format) && typeof voter === 'string') {
        this.sql.exec(`
          INSERT INTO inquiry_learning_formats (category, voter, format, day) VALUES (?, ?, ?, ?)
          ON CONFLICT (category, voter) DO UPDATE SET format = excluded.format, day = excluded.day
        `, formatCategory, voter, format, day);
      }
      const votes = formatCategories.has(category) ? this.sql.exec(`
        SELECT format, COUNT(*) AS total FROM inquiry_learning_formats
        WHERE category = ? AND day >= ? GROUP BY format ORDER BY total DESC
      `, category, since).toArray() : [];
      const total = votes.reduce((sum, row) => sum + row.total, 0);
      // Require agreement across members and allow a changed preference to replace an earlier one.
      const preferred = votes[0]?.total >= 2 && votes[0].total * 3 >= total * 2 ? votes[0].format : undefined;
      const searchFirst = guideQuery(category) ? shouldSearchFirst(this.sql.exec(`
        SELECT outcome FROM inquiry_learning_events
        WHERE category = ? AND revision = ? AND day >= ? AND outcome IS NOT NULL AND outcome <> 'failed'
        ORDER BY id DESC LIMIT 12
      `, category, revision, since).toArray()) : false;
      const id = this.sql.exec('INSERT INTO inquiry_learning_events (day, category, revision) VALUES (?, ?, ?) RETURNING id',
        day, category, revision).one().id;
      return { id, format: preferred, searchFirst };
    });
  }

  complete(id, outcome) {
    if (!Number.isSafeInteger(id) || id < 1 || !outcomes.has(outcome)) return false;
    // Duplicate completion requests cannot change the recorded outcome.
    this.sql.exec('UPDATE inquiry_learning_events SET outcome = ? WHERE id = ? AND outcome IS NULL', outcome, id);
    return true;
  }

  purge(now = Date.now()) {
    const since = Math.floor(now / DAY) - RETENTION_DAYS + 1;
    this.sql.exec('DELETE FROM inquiry_learning_events WHERE day < ?', since);
    this.sql.exec('DELETE FROM inquiry_learning_formats WHERE day < ?', since);
  }
}
