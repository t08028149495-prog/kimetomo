export const CHAT_MODEL = '@cf/openai/gpt-oss-20b';
export const REASONING_MODEL = '@cf/openai/gpt-oss-120b';

const helpWords = /キメ友|運営|使い方|ルール|規約|ログイン|登録|公開範囲|アカウント|プロフィール|通知|設定|通報|アンケート|退会|保存|添付|画面|投稿|グループ|DM|ダイレクトメッセージ|チャット|メンバー|ブロック|ミュート|画像|写真|ガイド/iu;
const analysis = /整理|比較|段取り|順番|優先|手順|場合分け|メリット|デメリット|理由も|理由と|選択肢|どう両立|それぞれ|踏まえ|丁寧に考|詳しく考|計算|条件|2つ|二つ|両方|二案|2案|別々|まとめて考/iu;
const social = /友達|友人|職場|家族|相手|誘い|断|返事|返信|ことば|文案|言い方|気持ち|距離|相談|約束|予定/iu;
const instructions = /教えて|調べて|なぜ|どう|どこ|どれ|何|いつ|できる|知りたい|話したい|きいて|お願い|手伝|作って|考えて|アドバイス|心配|怖い|助け|死|危険|暴力|自傷/iu;

export function quickConversation(message, history, help) {
  if (help || helpWords.test(message) || instructions.test(message) || /[?？]/u.test(message)) return false;
  const greeting = /^(?:おはよう(?:ございます)?|こんにちは|こんばんは|やっほー|おつかれ(?:さま)?|お疲れ(?:さま)?|ありがとう(?:ございます)?|おやすみ)[\s！!。〜～]*$/u;
  if (greeting.test(message) && !/^(?:ありがとう|お疲れ|おつかれ)/u.test(message)) return true;
  if (message.length > 65 || history.some(turn => helpWords.test(turn.user))) return false;
  return greeting.test(message) || /(?:楽しかった|うれしかった|嬉しかった|おいしかった|美味しかった|いい天気|のんびりした|散歩した|行ってきた|読んだよ|見たよ|観たよ|食べたよ|疲れたよ?)[\s！!。〜～]*$/u.test(message);
}

export function needsReasoning(message, history, details) {
  if (/自殺|自傷|死にたい|今すぐ助け|危険が迫/u.test(message)) return false;
  if (analysis.test(message) && (message.length >= 35 || social.test(message) || history.length > 1)) return true;
  const conditions = message.match(/(?:けど|だけど|ただし|一方|とはいえ|また|まず|次に|最後に|せず|したくない|までに)/gu) || [];
  return social.test(message) && (conditions.length >= 2 || (details.length >= 2 && message.length >= 45));
}

export function conversationDetails(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-3).filter(item => typeof item === 'string')
    .map(item => item.replace(/[\u0000-\u001f\u007f]+/gu, ' ').trim().slice(0, 180)).filter(Boolean);
}

export function practiceInput(value) {
  if (!['start', 'reply', 'feedback'].includes(value?.phase) || typeof value.scenario !== 'string') return;
  const scenario = value.scenario.trim().slice(0, 300);
  return scenario ? { phase: value.phase, scenario } : undefined;
}

export function practicePrompt(practice) {
  const instruction = practice.phase === 'feedback'
    ? '相手役を終え、利用者が実際に返した内容から、自然にできた点を一つ、次に使える言い直しを一つ返してください。利用者の返答がまだない場合は、その場面で使える短い文例を示してください。'
    : '架空の練習の相手役として、日本語で相手の発言を一つだけ返し、利用者の返答を待ってください。会話を先に進めず、利用者の発言を作らないでください。初回は設定に合う自然な一言から始めてください。';
  return 'キメ友AIによる会話の練習です。実在の相手とは別の架空の役を扱います。危険な依頼や脅しには加担せず、安全なやり取りを促してください。違法薬物の取引や暴力・自傷の具体的な方法、性的なやり取りに加担しないでください。名前・連絡先・実際のDMの全文は求めないでください。' + instruction;
}
