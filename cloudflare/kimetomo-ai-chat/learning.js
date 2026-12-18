const topics = {
  notifications: /(?:プッシュ通知|通知|お知らせ).{0,20}(?:来な|こな|届か|出な|鳴ら|受け取れ|オン|オフ|設定)|(?:オン|オフ|設定).{0,12}(?:プッシュ通知|通知)/u,
  install: /ホーム画面.{0,15}(?:追加|置)|(?:アプリ|PWA).{0,12}(?:入れ方|インストール)/iu,
  profile: /(?:プロフィール|自己紹介|表示名|アイコン).{0,20}(?:変更|編集|変え|設定|直し)/u,
  messages: /(?:DM|個人チャット).{0,20}(?:使い方|送り方|送る方法|どう送|始め方|ピン留め|受け取り方|受信設定)/iu,
  timeline: /(?:タイムライン|アンケート|投稿).{0,16}(?:投稿方法|投稿する方法|投稿の仕方|やり方|作り方|削除方法|どうやって|編集方法)/u,
};
const topicNames = new Set(Object.keys(topics));
const WEEK = 7 * 86400 * 1000;
const DAY = 86400 * 1000;
const WINDOW = 4 * WEEK;
const VERSION = 1;
const encoder = new TextEncoder();

export function learningTopic(message, body) {
  if (body.practice || body.continuation || body.saveContinuation || body.conversationDetails?.length) return;
  const text = message.normalize('NFKC');
  if (/https?:\/\/|[@＠]|[0-9]{5,}|(?:パスワード|認証コード|電話番号|通報)/iu.test(text)) return;
  const matches = Object.entries(topics).filter(([, pattern]) => pattern.test(text));
  if (matches.length === 1) return matches[0][0];
}

export const STEP_BY_STEP = '\n通常の使い方案内では、最初に結論を一文で答え、利用者が今すぐ試せる最初の一手を画面上の項目名で示してください。質問が明確なら、聞き返す前にその一手を案内してください。続きの手順まで必要な質問や詳しい説明を求められた場合は、必要な範囲で続けてください。';

function confidenceBounds(yes, count) {
  const rate = yes / count;
  const z = 1.96;
  const center = rate + z ** 2 / (2 * count);
  const margin = z * Math.sqrt((rate * (1 - rate) + z ** 2 / (4 * count)) / count);
  const scale = 1 + z ** 2 / count;
  return [(center - margin) / scale, (center + margin) / scale];
}

export function selectReplyStyle(rows, bucket) {
  const standard = rows.find(row => row.style === 0);
  const guided = rows.find(row => row.style === 1);
  if (standard?.total >= 10 && guided?.total >= 10) {
    const [standardLow, standardHigh] = confidenceBounds(standard.yes, standard.total);
    const [guidedLow, guidedHigh] = confidenceBounds(guided.yes, guided.total);
    // Keep checking both approaches as the recent votes change.
    if (guidedLow > standardHigh) return bucket < 9 ? 1 : 0;
    if (standardLow > guidedHigh) return bucket < 1 ? 1 : 0;
  }
  return bucket < 5 ? 1 : 0;
}

export class ReplyLearning {
  constructor(sql) {
    this.sql = sql;
    sql.exec(`
      CREATE TABLE IF NOT EXISTS reply_learning_key (
        slot INTEGER PRIMARY KEY CHECK (slot = 1), value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS reply_learning_votes (
        topic TEXT NOT NULL, member TEXT NOT NULL, voted_at INTEGER NOT NULL,
        version INTEGER NOT NULL, style INTEGER NOT NULL, helpful INTEGER NOT NULL,
        PRIMARY KEY (topic, member)
      );
      CREATE INDEX IF NOT EXISTS reply_learning_votes_date ON reply_learning_votes (voted_at);
    `);
  }

  async key() {
    if (this.signingKey) return this.signingKey;
    let value = this.sql.exec('SELECT value FROM reply_learning_key WHERE slot = 1').toArray()[0]?.value;
    if (!value) {
      value = encode(crypto.getRandomValues(new Uint8Array(32)));
      this.sql.exec('INSERT INTO reply_learning_key (slot, value) VALUES (1, ?)', value);
    }
    this.signingKey = crypto.subtle.importKey('raw', decode(value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    return this.signingKey;
  }

  async sign(text) {
    return new Uint8Array(await crypto.subtle.sign('HMAC', await this.key(), encoder.encode(text)));
  }

  async inquiryVoter(category, member) {
    return encode(await this.sign(`inquiry:${category}:${member}`));
  }

  async assign(topic, member, now = Date.now()) {
    if (!topicNames.has(topic) || typeof member !== 'string') return;
    const bucketBytes = await this.sign(`bucket:${topic}:${member}`);
    const bucket = ((bucketBytes[0] * 256 + bucketBytes[1]) * 10) >>> 16;
    const rows = this.sql.exec(`
      SELECT style, SUM(helpful) AS yes, COUNT(*) AS total FROM reply_learning_votes
      WHERE topic = ? AND version = ? AND voted_at >= ? GROUP BY style
    `, topic, VERSION, now - WINDOW).toArray();
    const style = selectReplyStyle(rows, bucket);
    const data = `${VERSION}.${topic}.${style}.${now}`;
    const signature = encode(await this.sign(`ticket:${member}:${data}`));
    return { style, ticket: `${data}.${signature}` };
  }

  async record(member, ticket, helpful, now = Date.now()) {
    if (typeof member !== 'string' || typeof helpful !== 'boolean' || typeof ticket !== 'string') return false;
    const match = /^(\d{1,3})\.([a-z]{1,24})\.([01])\.(\d{13})\.([\w-]{43})$/.exec(ticket);
    if (!match) return false;
    const [, version, topic, style, issued, signature] = match;
    if (Number(version) !== VERSION || !topicNames.has(topic) || now - Number(issued) > DAY || Number(issued) > now) return false;
    const data = ticket.slice(0, ticket.lastIndexOf('.'));
    if (!await crypto.subtle.verify('HMAC', await this.key(), decode(signature), encoder.encode(`ticket:${member}:${data}`))) return false;

    const memberKey = encode(await this.sign(`voter:${topic}:${member}`));
    this.sql.exec(`
      INSERT INTO reply_learning_votes (topic, member, voted_at, version, style, helpful)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (topic, member) DO UPDATE SET voted_at = excluded.voted_at,
        version = excluded.version, style = excluded.style, helpful = excluded.helpful
      WHERE reply_learning_votes.voted_at < ? OR reply_learning_votes.version < excluded.version
    `, topic, memberKey, now, VERSION, Number(style), Number(helpful), now - WINDOW);
    return true;
  }

  purge(now = Date.now()) {
    this.sql.exec('DELETE FROM reply_learning_votes WHERE voted_at < ?', now - WINDOW);
  }
}

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode(text) {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
}
