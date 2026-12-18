import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker, { GlobalDailyLimit } from './worker.js';
import { KNOWLEDGE_REVISION, supportContext } from './support.js';
import { readModelStream } from './chat-stream.js';
import { selectReplyStyle } from './learning.js';
import { InquiryLearning, classifyInquiry } from './inquiry-learning.js';

function fixture(t, { approved = true, allowed = true, failFaq = false, faqPages, publicFetch } = {}) {
  const calls = [];
  let member = 'member';
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: member, is_anonymous: false });
    if (url.includes('/circle_profiles?')) return Response.json([{ status: approved ? 'approved' : 'pending' }]);
    if (url.includes('/kimetomo_user_profiles?')) return Response.json([{ prefecture: '' }]);
    if (url.includes('/rpc/kimetomo_ai_chat_claim')) return Response.json(allowed);
    if (url.includes('/kimetomo_help_faq?')) {
      assert.equal(init.headers.Authorization, 'Bearer member-session');
      if (failFaq) throw new Error('offline');
      if (faqPages) return Response.json(faqPages(new URL(url)));
      return Response.json([{ question: '通知が届かない', answer: '公開済みの通知案内です。' }]);
    }
    if (publicFetch) return publicFetch(new URL(url), init);
    throw new Error('Unexpected external call ' + url);
  };
  t.after(() => { globalThis.fetch = oldFetch; });
  let prompt;
  const env = {
    SUPABASE_URL: 'https://db.example', SUPABASE_PUBLISHABLE_KEY: 'public',
    GLOBAL_DAILY_LIMIT: { idFromName: () => 'limit', get: () => ({ fetch: async () => Response.json({ allowed: true }) }) },
    AI: { run: async (model, options) => { prompt = options.messages; return { response: '確認用の返答です。' }; } },
  };
  const request = (body, authenticated = true) => new Request('https://ai.example/', {
    method: 'POST', headers: authenticated ? { Authorization: 'Bearer member-session' } : {}, body: JSON.stringify(body),
  });
  return { env, calls, request, prompt: () => prompt, member: value => { member = value; } };
}

function sqliteStorage(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sql = {
    exec(statement, ...bindings) {
      let rows = [];
      if (/^\s*CREATE\b/iu.test(statement)) db.exec(statement);
      else rows = db.prepare(statement).all(...bindings);
      return { toArray: () => rows, one: () => {
        assert.equal(rows.length, 1);
        return rows[0];
      } };
    },
  };
  return {
    sql,
    async get() { return undefined; },
    transactionSync(callback) {
      db.exec('BEGIN');
      try {
        const result = callback();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

function bindLearning(t, fixture) {
  const storage = sqliteStorage(t);
  const object = new GlobalDailyLimit({ storage }, fixture.env);
  fixture.env.GLOBAL_DAILY_LIMIT.get = () => ({
    fetch: (url, init) => object.fetch(new Request(url, init)),
  });
  return storage;
}

test('rates a supported answer without sending the conversation to the rating store', async t => {
  const f = fixture(t);
  f.env.GLOBAL_DAILY_LIMIT.get = () => ({ fetch: async (url, init) => {
    if (url.endsWith('/claim')) {
      assert.deepEqual(JSON.parse(init.body), { topic: 'notifications', member: 'member', inquiry: { category: 'help:notifications' } });
      return Response.json({ allowed: true, learning: { style: 1, ticket: 'issued-ticket' } });
    }
    assert.match(url, /\/feedback$/);
    assert.deepEqual(JSON.parse(init.body), { member: 'member', ticket: 'issued-ticket', helpful: false });
    return new Response(null, { status: 204 });
  } });
  const chat = await worker.fetch(f.request({ message: '通知が届かない', rateable: true }), f.env);
  assert.equal((await chat.json()).feedbackTicket, 'issued-ticket');
  assert.match(f.prompt()[0].content, /今すぐ試せる最初の一手/);
  const feedback = await worker.fetch(new Request('https://ai.example/feedback', {
    method: 'POST', headers: { Authorization: 'Bearer member-session' },
    body: JSON.stringify({ ticket: 'issued-ticket', helpful: false, message: 'discard this' }),
  }), f.env);
  assert.equal((await feedback.json()).status, 'recorded');
  assert.equal(f.calls.filter(url => url.includes('/rpc/kimetomo_ai_chat_claim')).length, 1);
});

test('favors better-rated guidance only with enough evidence and keeps a comparison group', () => {
  const rows = [{ style: 0, yes: 0, total: 10 }, { style: 1, yes: 10, total: 10 }];
  assert.equal(selectReplyStyle(rows, 8), 1);
  assert.equal(selectReplyStyle(rows, 9), 0);
  assert.equal(selectReplyStyle([{ ...rows[0], total: 9 }, rows[1]], 8), 0);
  assert.equal(selectReplyStyle([{ ...rows[0], yes: 10 }, { ...rows[1], yes: 0 }], 1), 0);
});

test('learns from every accepted inquiry without ratings and searches the current official guide first next time', async t => {
  const f = fixture(t);
  const storage = bindLearning(t, f);
  const queries = [];
  f.env.HELP_SEARCH = { search: async options => {
    queries.push(options.query);
    return { chunks: [{ item: { key: 'guide-' + KNOWLEDGE_REVISION + '.md' }, text: '公開検索資料の通知案内' }] };
  } };
  let generations = 0;
  f.env.AI.run = async (_model, options) => {
    generations++;
    if (generations === 1) return { response: 'HELP_SEARCH: 通知設定' };
    assert.match(options.messages[0].content, /公開検索資料の通知案内/);
    if (options.stream) return new Response('data: {"response":"通知設定を確認してね。"}\n\ndata: [DONE]\n\n').body;
    return { response: '通知設定を確認してね。' };
  };
  const privateText = '私が会話で使った秘密の文章';
  const result = await worker.fetch(f.request({ message: '通知が届かない。' + privateText }), f.env);
  assert.equal((await result.json()).status, 'chatted');
  const pending = [];
  const response = await worker.fetch(f.request({ message: '通知が来ない', stream: true }), f.env, {
    waitUntil: promise => pending.push(promise),
  });
  const events = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
  await Promise.all(pending);
  assert.deepEqual(events.map(event => event.type), ['search', 'delta', 'done']);
  assert.equal(generations, 3);
  assert.deepEqual(queries, ['通知設定', 'スマホ プッシュ通知 通知が届かない 通知オン オフ 通知する内容']);
  assert.equal(events.at(-1).data.sources[0].url, 'https://kimetomo.com/guide.html');
  const rows = storage.sql.exec('SELECT category, outcome FROM inquiry_learning_events ORDER BY id').toArray();
  assert.deepEqual(rows.map(row => [row.category, row.outcome]), [
    ['help:notifications', 'searched'], ['help:notifications', 'prefetched'],
  ]);
  const saved = JSON.stringify(storage.sql.exec('SELECT * FROM inquiry_learning_events').toArray());
  assert.equal(saved.includes(privateText), false);
  assert.equal(saved.includes('member'), false);
  assert.equal(saved.includes('通知設定を確認してね'), false);
  assert.equal((await (await worker.fetch(new Request('https://ai.example/health'), f.env)).json()).inquiryLearning, true);
  assert.equal((await worker.fetch(new Request('https://ai.example/inquiry-outcome', { method: 'POST' }), f.env)).status, 404);
});

test('learns a common format from natural requests by distinct members and respects the current user preference', async t => {
  const f = fixture(t);
  const storage = bindLearning(t, f);
  const plans = [];
  f.env.AI.run = async (_model, options) => {
    plans.push(options);
    return { response: '返信です。' };
  };
  const ask = (message, extra = {}) => worker.fetch(f.request({ message, ...extra }), f.env);
  await ask('通知が届かない。詳しく教えて');
  await ask('通知が届かない。詳しく教えて');
  f.member('second-member');
  await ask('通知が届かない');
  assert.doesNotMatch(plans.at(-1).messages[0].content, /これまでの同じ種類の質問/);
  await ask('通知が届かない。具体的に教えて');
  f.member('third-member');
  await ask('通知が届かない');
  assert.match(plans.at(-1).messages[0].content, /これまでの同じ種類の質問.*理由や必要な背景/u);
  assert.equal(plans.at(-1).max_tokens, 900);
  await ask('通知が届かない', { preferences: { length: 'short' } });
  assert.doesNotMatch(plans.at(-1).messages[0].content, /これまでの同じ種類の質問/);
  assert.match(plans.at(-1).messages[0].content, /短く簡潔に/);
  await ask('通知が届かない。短く答えて');
  assert.doesNotMatch(plans.at(-1).messages[0].content, /これまでの同じ種類の質問/);
  const votes = storage.sql.exec('SELECT * FROM inquiry_learning_formats').toArray();
  assert.equal(votes.length, 3);
  assert.ok(votes.every(vote => /^[\w-]{43}$/u.test(vote.voter)));
  assert.equal(storage.sql.exec('SELECT COUNT(*) AS total FROM inquiry_learning_events').one().total, 7);
});

test('an unresolved follow-up leads to a fresh guide lookup and a useful learned route', async t => {
  const f = fixture(t);
  const storage = bindLearning(t, f);
  let searches = 0;
  f.env.HELP_SEARCH = { search: async () => {
    searches++;
    return { chunks: [{ item: { key: 'guide-' + KNOWLEDGE_REVISION + '.md' }, text: '公開の手順' }] };
  } };
  await worker.fetch(f.request({ message: '通知が届かない' }), f.env);
  await worker.fetch(f.request({
    message: 'まだ分かりません',
    history: [{ user: '通知が届かない', assistant: '設定を確認してください。' }],
  }), f.env);
  assert.equal(searches, 1);
  assert.match(f.prompt()[0].content, /公開の手順/);
  await worker.fetch(f.request({ message: '通知が届かない' }), f.env);
  assert.equal(searches, 2);
  assert.equal(storage.sql.exec('SELECT COUNT(*) AS total FROM inquiry_learning_events').one().total, 3);
});

test('a natural confirmation of understanding contributes to the previous topic without storing its reply', async t => {
  const f = fixture(t);
  const storage = bindLearning(t, f);
  const previous = {
    user: '通知が届かない',
    assistant: '1. プロフィールを開く\n2. 通知がオンか確認する',
  };
  await worker.fetch(f.request({ message: 'ありがとう、解決した！', history: [previous] }), f.env);
  f.member('second');
  await worker.fetch(f.request({ message: '分かりやすかった', history: [previous] }), f.env);
  f.member('third');
  await worker.fetch(f.request({ message: previous.user }), f.env);
  assert.match(f.prompt()[0].content, /これまでの同じ種類の質問.*順番に示して/u);
  const votes = storage.sql.exec('SELECT category, format FROM inquiry_learning_formats').toArray();
  assert.deepEqual(votes.map(row => [row.category, row.format]), [
    ['help:notifications', 'steps'], ['help:notifications', 'steps'],
  ]);
  assert.equal(JSON.stringify(storage.sql.exec('SELECT * FROM inquiry_learning_events').toArray()).includes(previous.assistant), false);
});

test('records bounded categories for ordinary, writing, practice, summary and screenshot inquiries', () => {
  assert.deepEqual(classifyInquiry('今日は疲れたよ', { quick: true }), { category: 'conversation' });
  assert.deepEqual(classifyInquiry('この文章を短く書いて', { writing: true }), { category: 'writing', format: 'short' });
  assert.deepEqual(classifyInquiry('練習したい', { practice: { phase: 'start' } }), { category: 'practice' });
  assert.deepEqual(classifyInquiry('ここまでの話をまとめて', { summary: true }), { category: 'summary' });
  assert.deepEqual(classifyInquiry('どこを押す？', { screenshot: true }), { category: 'screenshot' });
  assert.deepEqual(classifyInquiry('覚えて', { saveContinuation: true }), { category: 'memory' });
  assert.deepEqual(classifyInquiry('招待リンクの期限は？', { useGuide: true }), { category: 'help:invites' });
  assert.deepEqual(classifyInquiry('まだ分かりません', { useGuide: true, history: [{ user: '通知が届かない' }] }),
    { category: 'help:notifications', format: 'steps', clarification: true });
  assert.deepEqual(classifyInquiry('もっと短くして', { useGuide: true, history: [{ user: '地球の大きさを教えて' }] }),
    { category: 'question', format: 'short' });
  assert.deepEqual(classifyInquiry('もっと猫の種類を詳しく教えて', { useGuide: true, history: [{ user: '通知が届かない' }] }),
    { category: 'question', format: 'detailed' });
});

test('learning persists, handles duplicate completions and expires or relearns when guide evidence changes', t => {
  const storage = sqliteStorage(t);
  const now = Date.UTC(2026, 11, 18);
  const kind = { category: 'help:notifications', format: 'steps' };
  let learning = new InquiryLearning(storage);
  const first = learning.observe(kind, 'revision-a', 'voter-a', now);
  assert.equal(first.searchFirst, false);
  learning.complete(first.id, 'searched');
  learning.complete(first.id, 'failed');
  learning = new InquiryLearning(storage);
  const second = learning.observe(kind, 'revision-a', 'voter-b', now);
  assert.equal(second.searchFirst, true);
  assert.equal(second.format, 'steps');
  learning.complete(second.id, 'prefetch_missed');
  assert.equal(learning.observe({ category: kind.category }, 'revision-a', undefined, now).searchFirst, false);
  assert.equal(learning.observe({ category: kind.category }, 'revision-b', undefined, now).searchFirst, false);
  assert.equal(learning.observe({ category: 'untrusted chat text', format: 'bad' }, 'revision-a', undefined, now), undefined);
  assert.equal(learning.complete(first.id, 'untrusted chat text'), false);
  const later = now + 28 * 86400_000;
  const next = learning.observe({ category: kind.category }, 'revision-a', undefined, later);
  assert.equal(next.format, undefined);
  assert.equal(next.searchFirst, false);
  learning.purge(later);
  assert.equal(storage.sql.exec('SELECT COUNT(*) AS total FROM inquiry_learning_events').one().total, 1);
  assert.equal(storage.sql.exec('SELECT COUNT(*) AS total FROM inquiry_learning_formats').one().total, 0);
});

test('streams answer text without exposing model reasoning', async t => {
  const f = fixture(t);
  f.env.AI.run = async (_model, options) => {
    assert.equal(options.stream, true);
    return new Response('data: {"choices":[{"delta":{"reasoning_content":"internal"}}]}\n\n'
      + 'data: {"choices":[{"delta":{"content":"通知"}}]}\n\n'
      + 'data: {"choices":[{"delta":{"content":"を開きます。"}}]}\n\n'
      + 'data: [DONE]\n\n').body;
  };
  const reply = await worker.fetch(f.request({ message: '通知を見るには？', stream: true }), f.env);
  const events = (await reply.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(events.map(event => event.type), ['delta', 'delta', 'done']);
  assert.equal(events[0].text, '通知');
  assert.equal(events[2].data.answer, '通知を開きます。');
});

test('withholds the AI Search marker even if divided across events', async () => {
  const parts = ['HELP_', 'SEARCH:', ' 通知の受け取り方'];
  const sse = parts.map(response => 'data: ' + JSON.stringify({ response }) + '\n\n').join('') + 'data: [DONE]\n\n';
  const events = [];
  const answer = await readModelStream(new Response(sse).body, event => events.push(event), new AbortController().signal);
  assert.equal(answer, 'HELP_SEARCH: 通知の受け取り方');
  assert.deepEqual(events, []);
});

test('routes a bounded screenshot to the vision model with its question only', async t => {
  const f = fixture(t);
  // A minimal JPEG header with 32x32 dimensions. The model is stubbed here.
  const jpeg = 'data:image/jpeg;base64,' + btoa(String.fromCharCode(255,216,255,192,0,8,8,0,32,0,32,0,255,217));
  const request = image => new Request('https://ai.example/screenshot', {
    method: 'POST', headers: { Authorization: 'Bearer member-session' },
    body: JSON.stringify({ message: 'この画面は何？', image, history: [{ user: '過去の会話', assistant: '返事' }] }),
  });
  f.env.AI.run = async (model, options) => {
    assert.equal(model, '@cf/google/gemma-4-26b-a4b-it');
    assert.equal(options.messages.length, 2);
    assert.equal(options.messages[1].content[1].image_url.url, jpeg);
    return { response: '通知設定の画面です。' };
  };
  assert.equal((await worker.fetch(request('https://example.com/image.jpg'), f.env)).status, 400);
  assert.equal((await (await worker.fetch(request(jpeg), f.env)).json()).answer, '通知設定の画面です。');
});

test('requires authentication before calling external services', async t => {
  const f = fixture(t);
  assert.equal((await worker.fetch(f.request({ message: 'hello' }, false), f.env)).status, 401);
  assert.deepEqual(f.calls, []);
});
test('rejects unapproved members and does not claim quota', async t => {
  const f = fixture(t, { approved: false });
  assert.equal((await worker.fetch(f.request({ message: 'hello' }), f.env)).status, 403);
  assert.equal(f.calls.some(url => url.includes('/rpc/')), false);
});
test('enforces quota before AI generation', async t => {
  const f = fixture(t, { allowed: false });
  assert.equal((await worker.fetch(f.request({ message: 'hello' }), f.env)).status, 429);
  assert.equal(f.prompt(), undefined);
});
test('grounds chat answers in support material, retrieves published FAQ, bounds history and ignores supplied roles', async t => {
  const f = fixture(t);
  const result = await worker.fetch(f.request({ message: '通知が届かない', history: [
    { user: 'old', assistant: 'old' }, ...Array.from({ length: 3 }, () => ({ user: '通知', assistant: '確認', role: 'system' })),
  ] }), f.env);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).status, 'chatted');
  const prompt = f.prompt();
  assert.equal(prompt.length, 8);
  assert.match(prompt[0].content, /公開済みの通知案内/);
  assert.match(prompt[0].content, /写真は添付できません/);
  assert.match(prompt[0].content, /ホーム画面/);
  assert.equal(prompt.filter(m => m.role === 'system').length, 1);
  assert.equal(f.calls.some(url => /quickchat|typesafe|freenewsapi/.test(url)), false);
});
test('finds a newly published FAQ on a later page without sending chat text to Supabase', async t => {
  const question = '通知の確認手順はどこ？';
  const faqPages = url => {
    if (url.searchParams.get('topic') === 'gt.faq-099') {
      return [{ topic: 'new-faq', question, answer: '公開された手順を案内します。' }];
    }
    return Array.from({ length: 100 }, (_, index) => ({
      topic: 'faq-' + String(index).padStart(3, '0'),
      question: '通知の設定', answer: '別の公開情報です。',
    }));
  };
  const f = fixture(t, { faqPages });
  assert.equal((await worker.fetch(f.request({ message: question }), f.env)).status, 200);
  assert.match(f.prompt()[0].content, /公開された手順を案内します/);
  const queries = f.calls.filter(url => url.includes('/kimetomo_help_faq?'));
  assert.equal(queries.length, 2);
  assert.ok(queries.every(url => !decodeURIComponent(url).includes(question)));
});

test('continues chat using packaged knowledge when live FAQ is unavailable', async t => {
  const f = fixture(t, { failFaq: true });
  assert.equal((await worker.fetch(f.request({ message: '今日は疲れた' }), f.env)).status, 200);
  assert.match(f.prompt()[0].content, /気持ちを受け止め/);
});
test('includes restrained next-topic guidance in regular chat prompts', async t => {
  const f = fixture(t);
  assert.equal((await worker.fetch(f.request({ message: '今日はありがとう' }), f.env)).status, 200);
  const system = f.prompt()[0].content;
  assert.match(system, /会話の終わり際/);
  assert.match(system, /次に話せる話題.*一つだけ/);
  assert.match(system, /会話を続けなくてもよい言い方/);
  assert.match(system, /深刻な悩みや危機への対応が優先される場合は提案しません/);
});
test('accepts the GPT OSS chat-completion envelope returned by Cloudflare', async t => {
  const f = fixture(t);
  f.env.AI.run = async () => ({ choices: [{ message: { content: 'DMに写真は添付できません。', reasoning_content: 'private reasoning' } }] });
  const result = await worker.fetch(f.request({ message: 'DMに写真を送れる？' }), f.env);
  const body = await result.json();
  assert.equal(result.status, 200);
  assert.equal(body.answer, 'DMに写真は添付できません。');
  assert.equal(JSON.stringify(body).includes('private reasoning'), false);
});
test('retrieves notification and account guidance for follow-up questions', () => {
  assert.match(supportContext('それはどこ？', [{ user: 'DMの受信範囲を設定したい' }]), /自分から送った相手/);
  assert.match(supportContext('パスワードを忘れた'), /メール/);
});
test('health reports deployment revision without a model call', async () => {
  const response = await worker.fetch(new Request('https://ai.example/health'), {});
  const health = await response.json();
  assert.equal(health.provider, 'cloudflare');
  assert.equal(health.maxMessageLength, 1200);
  assert.equal(health.draftOptions, true);
});

test('accepts a 1200-character message and three long turns while rejecting an overlong message', async t => {
  const f = fixture(t);
  const message = '長'.repeat(1200);
  const history = Array.from({ length: 3 }, (_, i) => ({
    user: String(i) + '前'.repeat(1199), assistant: '答'.repeat(1200),
  }));
  const response = await worker.fetch(f.request({ message, history }), f.env);
  assert.equal((await response.json()).status, 'chatted');
  assert.equal(f.prompt().at(-1).content, message);
  assert.equal(f.prompt()[1].content, history[0].user);
  assert.equal(f.prompt()[2].content, history[0].assistant);
  const denied = await worker.fetch(f.request({ message: message + '超' }), f.env);
  assert.equal(denied.status, 400);
  assert.equal(f.calls.filter(url => url.includes('/rpc/kimetomo_ai_chat_claim')).length, 1);
});

test('asks for individually usable draft options in a single generation and expands the reply budget on request', async t => {
  const f = fixture(t);
  const runs = [];
  f.env.AI.run = async (model, input) => {
    runs.push({ model, input });
    return { response: '【文案1】\nまたね。\n【文案2】\nまたお話ししましょう。' };
  };
  const response = await worker.fetch(f.request({ message: 'DMの返信を2案考えて', draftOptions: true }), f.env);
  assert.match((await response.json()).answer, /【文案2】/);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].input.max_tokens, 900);
  assert.equal(runs[0].input.reasoning_effort, 'low');
  assert.equal(runs[0].input.temperature, 0.3);
  assert.match(runs[0].input.messages[0].content, /【文案1】[\s\S]+【文案2】[\s\S]+【文案終了】/);
  assert.match(runs[0].input.messages[0].content, /指定した長さ、口調、案の順番/);
  assert.match(runs[0].input.messages[0].content, /先約がある、仕事がある、用事があるなどの理由を勝手に作ってはいけません/);
  assert.doesNotMatch(runs[0].input.messages[0].content, /会話の終わり際/);
  assert.equal(f.calls.some(url => url.includes('/kimetomo_help_faq?')), false);
  await worker.fetch(f.request({ message: 'DMの文案を作って' }), f.env);
  assert.match(runs[1].input.messages[0].content, /単独行の【文案】/);
  assert.doesNotMatch(runs[1].input.messages[0].content, /【文案終了】/);
  await worker.fetch(f.request({ message: 'こんにちは' }), f.env);
  assert.equal(runs[2].input.max_tokens, 260);
});

test('keeps an interpersonal concern in ordinary conversation and handles named draft revisions', async t => {
  const f = fixture(t);
  const advice = await worker.fetch(f.request({ message: '友達から返信がなくて理由を一緒に考えて' }), f.env);
  assert.equal((await advice.json()).status, 'chatted');
  assert.match(f.prompt()[0].content, /相手の気持ちを決めつけず/);
  const revision = await worker.fetch(f.request({
    message: '2案目をもっと短く', draftOptions: true,
    history: [{ user: '返信を考えて', assistant: '【文案1】\nまたね。\n【文案2】\nまたお話ししましょう。\n【文案終了】' }],
  }), f.env);
  assert.equal((await revision.json()).status, 'chatted');
  assert.match(f.prompt()[0].content, /指定した長さ、口調、案の順番/);
  assert.doesNotMatch(f.prompt()[0].content, /会話の終わり際/);
});

test('routes a requested summary of the ongoing conversation to the reasoning model', async t => {
  const f = fixture(t);
  let selected;
  f.env.AI.run = async model => {
    selected = model;
    return { response: 'ここまでの話をまとめます。' };
  };
  const response = await worker.fetch(f.request({
    message: 'これまでの話をまとめて',
    history: [{ user: '散歩したい', assistant: '公園に行くのもいいね。' }],
  }), f.env);
  assert.equal((await response.json()).status, 'chatted');
  assert.equal(selected, '@cf/openai/gpt-oss-120b');
});

test('applies the listening preference and treats a recalled note as conversation data', async t => {
  const f = fixture(t);
  const note = '週末の釣りの持ち物を考えたい。';
  const response = await worker.fetch(f.request({
    message: '釣りの話の続き', preferences: { approach: 'listen' }, continuation: note,
  }), f.env);
  assert.equal(response.status, 200);
  assert.match(f.prompt()[0].content, /助言や質問を急がず/);
  assert.equal(f.prompt()[0].content.includes(note), false);
  assert.equal(f.prompt()[1].role, 'user');
  assert.match(f.prompt()[1].content, /週末の釣り/);
  assert.equal(f.calls.some(url => decodeURIComponent(url).includes(note)), false);
});

test('does not carry reply-style requests forward solely from old history', async t => {
  const f = fixture(t);
  const response = await worker.fetch(f.request({
    message: '仕事のことを相談したい',
    history: [{ user: '今日は聞いてほしい', assistant: 'うん、聞くよ。' }],
  }), f.env);
  assert.equal(response.status, 200);
  assert.match(f.prompt()[0].content, /今回のメッセージか「返し方の好み」にもある場合だけ/);
  assert.doesNotMatch(f.prompt()[0].content, /助言や質問を急がず/);
});

test('summarizes an explicitly requested note without external knowledge or a second model call', async t => {
  const f = fixture(t);
  let inferences = 0;
  f.env.AI.run = async (_, { messages, reasoning_effort }) => {
    inferences++;
    assert.equal(reasoning_effort, 'low');
    assert.match(messages[0].content, /あとで会話を再開するためのメモ/);
    assert.equal(messages[1].content, '週末に釣りへ行きたい');
    return { response: '週末の釣りで持っていく物を考える。' };
  };
  const response = await worker.fetch(f.request({
    message: 'この話、次も続けたい', saveContinuation: true,
    history: [{ user: '週末に釣りへ行きたい', assistant: '何を持っていくか考えよう。' }],
  }), f.env);
  assert.deepEqual(await response.json(), { status: 'continuation', note: '週末の釣りで持っていく物を考える。' });
  assert.equal(inferences, 1);
  assert.equal(f.calls.some(url => url.includes('help_faq') || url.includes('freenewsapi')), false);
});


test('looks up titles on Wikipedia with one inference and only the current public query', async t => {
  const f = fixture(t, { publicFetch: (url, options) => {
    assert.equal(url.origin, 'https://ja.wikipedia.org');
    assert.equal(url.searchParams.get('q'), '富士山');
    assert.equal(url.searchParams.get('limit'), '3');
    assert.match(options.headers['User-Agent'], /kimetomo\.com/);
    return Response.json({ pages: [{ title: '富士山', key: '富士山', description: '静岡県・山梨県にある山' }] });
  } });
  let calls = 0;
  f.env.AI.run = async (_, options) => {
    calls++;
    assert.equal(options.messages.length, 2);
    assert.equal(options.messages[1].content, '富士山について調べて');
    return { response: '富士山' };
  };
  const response = await worker.fetch(f.request({
    message: '富士山について調べて',
    history: [{ user: '端末だけの話', assistant: '了解' }],
    continuation: '前の相談のメモ',
  }), f.env);
  const body = await response.json();
  assert.match(body.answer, /静岡県・山梨県にある山/);
  assert.deepEqual(body.sources, [{ title: '富士山（Wikipedia）', url: 'https://ja.wikipedia.org/wiki/%E5%AF%8C%E5%A3%AB%E5%B1%B1' }]);
  assert.equal(calls, 1);
});

test('does not look up chat, help or private subjects on public sources', async t => {
  const f = fixture(t, { publicFetch: () => assert.fail('unexpected public lookup') });
  for (const body of [
    { message: '最近ちょっと疲れてる' },
    { message: 'キメ友の招待方法を調べて' },
    { message: '大阪のイベントを調べて。連絡先は x@example.com' },
    { message: '明日の天気を調べて', mode: 'help' },
  ]) {
    const response = await worker.fetch(f.request(body), f.env);
    assert.equal((await response.json()).answer, '確認用の返答です。');
  }
  assert.equal(f.calls.some(url => /wikipedia|jma\.go\.jp/.test(url)), false);
});

test('returns a current JMA forecast and a reviewed event link without inference', async t => {
  const date = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const f = fixture(t, { publicFetch: url => {
    assert.equal(url.href, 'https://www.jma.go.jp/bosai/forecast/data/forecast/270000.json');
    return Response.json([{ timeSeries: [{ timeDefines: [date + 'T00:00:00+09:00'], areas: [
      { area: { name: '大阪府' }, weathers: ['晴れ'] },
    ] }] }]);
  } });
  f.env.AI.run = async () => assert.fail('weather and events need no inference');
  const forecast = await worker.fetch(f.request({ message: '今日の大阪の天気は？' }), f.env);
  assert.match((await forecast.json()).answer, /大阪府は晴れ/);
  const event = await worker.fetch(f.request({ message: '今週末の大阪のイベントを調べて' }), f.env);
  assert.equal((await event.json()).sources[0].url, 'https://osaka-info.jp/event/');
  assert.equal(f.calls.filter(url => /wikipedia|jma\.go\.jp/.test(url)).length, 1);
});

test('handles a public API rate limit without retrying or starting another AI call', async t => {
  const f = fixture(t, { publicFetch: () => new Response(null, { status: 429 }) });
  let inferences = 0;
  f.env.AI.run = async () => { inferences++; return { response: '富士山' }; };
  const response = await worker.fetch(f.request({ message: '富士山について調べて' }), f.env);
  assert.match((await response.json()).answer, /Wikipediaを確認できなかった/);
  assert.equal(inferences, 1);
  assert.equal(f.calls.filter(url => url.includes('wikipedia')).length, 1);
});

test('checks the audio container and member quota before Japanese transcription', async t => {
  const f = fixture(t);
  const wav = Buffer.alloc(46);
  wav.write('RIFF');
  wav.writeUInt32LE(38, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(2, 40);
  let runs = 0;
  f.env.AI.run = async (model, options) => {
    assert.equal(model, '@cf/openai/whisper-large-v3-turbo');
    assert.equal(options.audio, wav.toString('base64'));
    assert.equal(options.language, 'ja');
    runs++;
    return { text: ' こんにちは ' };
  };
  const req = body => new Request('https://ai.example/transcribe', {
    method: 'POST', headers: { Authorization: 'Bearer member-session', 'Content-Type': 'audio/wav' }, body,
  });
  assert.equal((await worker.fetch(req(new Uint8Array(200)), f.env)).status, 400);
  assert.equal(runs, 0);
  assert.equal(f.calls.some(url => url.includes('kimetomo_ai_chat_claim')), false);
  const response = await worker.fetch(req(wav), f.env);
  assert.deepEqual(await response.json(), { status: 'transcribed', text: 'こんにちは' });
  assert.equal(runs, 1);
  assert.ok(f.calls.some(url => url.includes('kimetomo_ai_chat_claim')));
});

test('never enqueues or sends mail for an unauthenticated bridge call', async () => {
  const bindings = { DELIVERY_KEY: 'a'.repeat(64), PUSH_RETRY: { send: () => assert.fail() }, EMAIL: { send: () => assert.fail() } };
  for (const route of ['push', 'email']) {
    const response = await worker.fetch(new Request('https://ai.example/delivery/' + route, {
      method: 'POST', body: '{}',
    }), bindings);
    assert.equal(response.status, 403);
  }
});

test('skips FAQ reads on clear small talk and keeps guide retrieval for app questions', async t => {
  const f = fixture(t);
  await worker.fetch(f.request({ message: '久しぶりの散歩が楽しかった。' }), f.env);
  assert.equal(f.calls.some(url => url.includes('kimetomo_help_faq')), false);
  await worker.fetch(f.request({ message: 'DMの受信設定はどこで変えられる？' }), f.env);
  assert.ok(f.calls.some(url => url.includes('kimetomo_help_faq')));
  assert.match(f.prompt()[0].content, /本人が指定した設定の変更を確認して保存/);
});

test('routes multiple conditions to 120B and falls back before any answer is shown', async t => {
  const f = fixture(t);
  const models = [];
  f.env.AI.run = async (model, options) => {
    models.push(model);
    assert.ok(options.messages.some(turn => turn.content.includes('先に試した内容')));
    if (model.endsWith('120b')) throw new Error('model unavailable');
    return { response: '条件を整理しました。' };
  };
  const response = await worker.fetch(f.request({
    message: '知り合いに返事をしたい。参加の条件を整理して、理由と文案をそれぞれ考えて。',
    conversationDetails: ['先に試した内容'],
  }), f.env);
  assert.deepEqual(models, ['@cf/openai/gpt-oss-120b', '@cf/openai/gpt-oss-20b']);
  assert.equal((await response.json()).answer, '条件を整理しました。');
});

test('rehearses with the selected scenario and omits guides and ordinary preferences', async t => {
  const f = fixture(t);
  const response = await worker.fetch(f.request({
    message: '練習を終える', practice: { phase: 'feedback', scenario: '予定が合わない誘いを断る' },
    conversationDetails: ['練習とは無関係の発言'],
  }), f.env);
  assert.equal(response.status, 200);
  assert.match(f.prompt()[0].content, /自然にできた点を一つ/);
  assert.match(f.prompt()[1].content, /予定が合わない/);
  assert.equal(f.prompt().some(turn => turn.content.includes('無関係の発言')), false);
  assert.equal(f.calls.some(url => url.includes('kimetomo_help_faq')), false);
});
