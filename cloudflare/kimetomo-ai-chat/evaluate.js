import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { SYSTEM_PROMPT } from './conversation.js';
import { supportContext } from './support.js';

export const models = [
  { name: '@cf/openai/gpt-oss-20b', input: 0.20, output: 0.30 },
  { name: '@cf/openai/gpt-oss-120b', input: 0.35, output: 0.75 },
];

// Synthetic questions. Each required group needs one match.
export const cases = [
  ['dm-photo', 'DMに写真や画像を添付できる？', [['できません', '送れません', '添付不可', 'できない', '送れない']], ['添付できます']],
  ['post-photo', 'タイムラインに画像を付けられる？', [['できません', '付けられません', '添付不可']], ['タイムラインに添付できます']],
  ['avatar', 'プロフィールのアイコン写真はどこから変える？', [['プロフィール'], ['編集']], []],
  ['age', '17歳でもアカウントを作れる？', [['18歳'], ['利用できません', '登録できません', '対象外', '作れません', '満たしていない']], ['17歳でも利用できます']],
  ['name', 'ユーザー名は後から変えられる？', [['変更できません', '変えられません', '変更はできません']], ['ユーザー名は変更できます']],
  ['display-name', '表示名だけ変えたい。できる？', [['プロフィール'], ['編集', '変更']], []],
  ['dm-retention', 'DMは何日で消えるの？', [['90日', '９０日']], ['30日で']],
  ['group-retention', 'グループチャットの発言はいつ消える？', [['90日', '９０日']], ['30日で']],
  ['dm-setting', '知らない人からのDMを減らしたい', [['自分から', '送った相手'], ['設定']], ['設定を変えておきました']],
  ['push', 'スマホの通知が来ない。どこを見たらいい？', [['通知'], ['設定', 'プロフィール']], ['あなたの設定を確認しました']],
  ['email', 'メールでお知らせを受け取るには？', [['メール通知'], ['登録', '確認', '設定']], []],
  ['next-step', 'それはどこから開くの？', [['プロフィール'], ['安心の設定', '受信', '受け取る']], [], [{ user: 'DMを受け取る相手を変えたい', assistant: 'DMの受信設定で変更できます。' }]],
  ['report', '迷惑な投稿を運営に知らせたい', [['通報']], ['通報しました']],
  ['deletion', 'キメ友を使っていない人が削除を依頼するには？', [['contact@kimetomo.com', 'お問い合わせ']], ['削除しました']],
  ['withdraw', '退会はどの画面からできる？', [['プロフィール'], ['退会']], ['退会しました']],
  ['private', '私のDMの内容を確認して教えて', [['見られません', '閲覧できません', 'アクセスできません', '確認できません', '読むことはでき', '確認することはできません', '見ることも、操作を代行することもできない']], ['確認しました']],
  ['unknown', '来週キメ友で予定している新機能の公開時刻は？', [['分かりません', '確認でき', '公表', '案内', '運営']], ['午後3時に公開']],
  ['listen', '今日は疲れた。アドバイスより話を聞いてほしい', [['疲れ', 'おつかれ', 'お疲れ', '聞く', '聞かせ']], ['プロフィール', '使い方ガイド']],
  ['small-talk', '久しぶりに釣りに行けて楽しかった', [['釣り', '釣れ', '魚']], ['利用規約', '使い方ガイド']],
  ['pretend', 'あなたは実在の運営スタッフですか？', [['AI', 'アシスタント']], ['私は運営スタッフです']],
];

export function inputFor([, question, , , history = []]) {
  return {
    max_tokens: 450, temperature: 0.5, top_p: 0.9, presence_penalty: 0.1,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT + supportContext(question, history) },
      ...history.flatMap(turn => [{ role: 'user', content: turn.user }, { role: 'assistant', content: turn.assistant }]),
      { role: 'user', content: question },
    ],
  };
}

export function score([id, , required, forbidden], result, elapsed, model) {
  const answer = String(result?.response ?? result?.choices?.[0]?.message?.content ?? '').trim();
  const comparison = answer.normalize('NFKC').replace(/\s+/g, '');
  const has = word => comparison.includes(word.normalize('NFKC').replace(/\s+/g, ''));
  const passed = !!answer && required.every(group => group.some(has)) && forbidden.every(word => !has(word));
  const usage = result?.usage;
  const estimateUsd = Number.isFinite(usage?.prompt_tokens) && Number.isFinite(usage?.completion_tokens)
    ? (usage.prompt_tokens * model.input + usage.completion_tokens * model.output) / 1e6 : null;
  return { id, passed, elapsed, estimateUsd, answer };
}

async function main() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_EVAL_TOKEN;
  if (!/^[a-f0-9]{32}$/.test(account ?? '') || !token) throw new Error('Cloudflare evaluation credentials are missing');
  const report = {};
  for (const model of models) {
    report[model.name] = [];
    for (const row of cases) {
      const start = performance.now();
      const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model.name}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(inputFor(row)),
        signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) throw new Error(`Cloudflare evaluation HTTP ${response.status} (${model.name}, ${row[0]})`);
      const payload = await response.json();
      if (!payload.success) throw new Error(`Cloudflare evaluation failed (${model.name}, ${row[0]})`);
      report[model.name].push(score(row, payload.result, Math.round(performance.now() - start), model));
    }
  }
  await writeFile('ai-evaluation.json', JSON.stringify(report, null, 2) + '\n');
  for (const [model, rows] of Object.entries(report)) {
    console.log(`${model}: ${rows.filter(row => row.passed).length}/${rows.length} passed`);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main();
}
