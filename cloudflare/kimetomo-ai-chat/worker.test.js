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
