import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';
import { supportContext } from './support.js';

function fixture(t, { approved = true, allowed = true, failFaq = false, faqPages } = {}) {
  const calls = [];
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'member', is_anonymous: false });
    if (url.includes('/circle_profiles?')) return Response.json([{ status: approved ? 'approved' : 'pending' }]);
    if (url.includes('/kimetomo_user_profiles?')) return Response.json([{ prefecture: '' }]);
    if (url.includes('/rpc/kimetomo_ai_chat_claim')) return Response.json(allowed);
    if (url.includes('/kimetomo_help_faq?')) {
      assert.equal(init.headers.Authorization, 'Bearer member-session');
      if (failFaq) throw new Error('offline');
      if (faqPages) return Response.json(faqPages(new URL(url)));
      return Response.json([{ question: '通知が届かない', answer: '公開済みの通知案内です。' }]);
    }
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
  return { env, calls, request, prompt: () => prompt };
}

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
  assert.equal((await response.json()).provider, 'cloudflare');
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

test('searches just the current public query and returns bounded, validated sources', async t => {
  const f = fixture(t);
  const calls = [];
  f.env.WEB_SEARCH_GATEWAY_ID = 'search-gateway';
  f.env.AI = {
    run: async (_, { messages }) => {
      calls.push(messages);
      return { response: calls.length === 1 ? '大阪 今週末 イベント' : '大阪のイベントが見つかったよ。' };
    },
    websearch: async options => {
      assert.deepEqual(options, { gatewayId: 'search-gateway', query: '大阪 今週末 イベント', provider: 'ceramic', limit: 3 });
      return Response.json({ items: [
        { url: 'https://events.example/osaka#part', title: '大阪のイベント', description: '市内の催しの案内。' },
        { url: 'javascript:alert(1)', title: '無効なリンク', description: '表示しない。' },
        { url: 'https://events.example/osaka', title: '同じページ', description: '表示しない。' },
      ] });
    },
  };
  const response = await worker.fetch(f.request({
    message: '大阪の今週末のイベントを調べて',
    history: [{ user: '端末だけの話', assistant: '了解' }],
    continuation: '前の相談のメモ',
  }), f.env);
  assert.deepEqual(await response.json(), {
    status: 'chatted', answer: '大阪のイベントが見つかったよ。', news: null,
    sources: [{ title: '大阪のイベント', url: 'https://events.example/osaka' }],
  });
  assert.doesNotMatch(JSON.stringify(calls), /端末だけの話|前の相談のメモ/);
  assert.match(calls[1][1].content, /市内の催しの案内/);
  assert.doesNotMatch(calls[1][1].content, /https:|無効なリンク/);
});

test('leaves chat, help and private subjects on the normal path', async t => {
  const f = fixture(t);
  f.env.WEB_SEARCH_GATEWAY_ID = 'search-gateway';
  let searches = 0;
  f.env.AI.websearch = async () => { searches++; throw new Error('unexpected search'); };
  for (const body of [
    { message: '最近ちょっと疲れてる' },
    { message: 'キメ友の招待方法を調べて' },
    { message: '大阪のイベントを調べて。連絡先は x@example.com' },
    { message: '明日の天気を調べて', mode: 'help' },
  ]) {
    const response = await worker.fetch(f.request(body), f.env);
    assert.equal((await response.json()).answer, '確認用の返答です。');
  }
  assert.equal(searches, 0);
});

test('says that search failed when the provider rejects the request', async t => {
  const f = fixture(t);
  f.env.WEB_SEARCH_GATEWAY_ID = 'search-gateway';
  let inferences = 0;
  f.env.AI.run = async () => { inferences++; return { response: '大阪 明日 天気' }; };
  f.env.AI.websearch = async () => new Response(null, { status: 402 });
  const response = await worker.fetch(f.request({ message: '大阪の明日の天気は？' }), f.env);
  assert.match((await response.json()).answer, /Web検索で確認できなかった/);
  assert.equal(inferences, 1);
});
