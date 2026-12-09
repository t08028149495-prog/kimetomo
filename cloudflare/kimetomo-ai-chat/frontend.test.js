import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

test('one chat form handles support questions, follow-ups and casual messages', async () => {
  const { window } = parseHTML('<html><body class="km-nav-ready"><div id="km-ai-faq-home"></div></body></html>');
  const calls = [];
  const reports = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'test-token' } } }) },
    rpc: async (name, payload) => { reports.push([name, { ...payload }]); return { error: null }; },
  };
  window.kmFaqSession = () => ({ client, user: { id: 'member' } });
  window.kmLite = { ready: true, on: true };
  const store = new Map();
  const localStorage = { getItem: key => store.get(key) ?? null, setItem: (k, v) => store.set(k, v), removeItem: key => store.delete(key), get length() { return store.size; }, key: i => [...store.keys()][i] };
  const context = vm.createContext({ window, document: window.document, MutationObserver: window.MutationObserver,
    localStorage, location: { origin: 'https://kimetomo.com', search: '' }, URL, URLSearchParams, AbortSignal, console,
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return Response.json({ status: 'chatted', answer: 'DMに写真は添付できません。<script>bad()</script>' });
    },
  });
  vm.runInContext(fs.readFileSync(new URL('../../js/ai-faq.js', import.meta.url), 'utf8'), context);
  const submit = async form => { form.dispatchEvent(new window.Event('submit', { cancelable: true })); await new Promise(resolve => setTimeout(resolve, 10)); };
  const doc = window.document;
  const form = doc.querySelector('[data-personal-chat] form');
  const input = form.querySelector('textarea');
  const transcript = doc.querySelector('.km-ai-transcript');
  const feedback = doc.querySelector('[data-chat-feedback]');
  assert.equal(doc.querySelectorAll('.km-ai-composer').length, 1);
  assert.equal(feedback.hidden, true);
  assert.equal(doc.querySelector('.km-ai-tools a[href="./guide.html"]').textContent, '使い方ガイド');
  assert.equal(doc.querySelector('.km-ai-tools a[href="./terms.html#contact"]').textContent, '運営に問い合わせる');
  input.value = 'DMに写真を送れる？';
  await submit(form);
  assert.match(transcript.querySelector('.km-ai-reply').textContent, /DMに写真は添付できません/);
  assert.equal(transcript.querySelector('script'), null);
  input.value = 'どうすればいい？';
  await submit(form);
  assert.equal(calls[1].body.history[0].user, 'DMに写真を送れる？');
  input.value = '今日は疲れた';
  await submit(form);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.url.startsWith('https://kimetomo-ai-chat.')));
  assert.ok(calls.every(call => call.body.mode === undefined));
  assert.match(transcript.textContent, /今日は疲れた/);

  assert.equal(feedback.hidden, false);
  assert.deepEqual(reports, []);
  const feedbackForm = feedback.querySelector('form');
  const feedbackInput = feedbackForm.querySelector('textarea');
  assert.equal(feedbackInput.value, '');
  feedbackInput.value = '  DMに写真を添付できますか？  ';
  await submit(feedbackForm);
  assert.deepEqual(reports, [['kimetomo_help_faq_suggest', { p_question: 'DMに写真を添付できますか？' }]]);
  assert.match(feedback.querySelector('[role="status"]').textContent, /受け付けました/);
  assert.equal(feedbackInput.value, '');
});

test('admin publishes a separately written FAQ without copying the submitted question', async () => {
  const { window } = parseHTML('<html><body><section id="admin"></section></body></html>');
  const submitted = '元の質問 <private> 当事者の情報';
  const changes = [];
  window.current = { id: 'admin' };
  window.kmIsAdmin = true;
  window.client = {
    from: table => {
      assert.equal(table, 'kimetomo_help_faq_suggestions');
      const query = {
        select: () => query,
        order: () => query,
        limit: async () => ({ data: [{ id: 'suggestion', question: submitted }] }),
      };
      return query;
    },
    rpc: async (name, payload) => { changes.push([name, { ...payload }]); return { error: null }; },
  };
  vm.runInContext(fs.readFileSync(new URL('../../js/admin-faq-review.js', import.meta.url), 'utf8'),
    vm.createContext({ window, document: window.document, MutationObserver: window.MutationObserver }));
  const queue = [...window.document.querySelectorAll('#admin > details')].at(-1);
  queue.open = true;
  queue.dispatchEvent(new window.Event('toggle'));
  await new Promise(resolve => setImmediate(resolve));

  const card = queue.querySelector('[data-questions] details');
  assert.equal(card.querySelector('summary').textContent, submitted);
  assert.equal(card.querySelector('private'), null);
  const form = card.querySelector('form');
  const [question, answer] = form.querySelectorAll('textarea');
  assert.equal(question.value, '');
  assert.equal(answer.value, '');
  question.value = '通知を設定するには？';
  answer.value = 'プロフィールから通知設定を開きます。';
  form.dispatchEvent(new window.Event('submit', { cancelable: true }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(changes, [['kimetomo_help_faq_resolve_suggestion', {
    p_id: 'suggestion', p_action: 'publish', p_question: '通知を設定するには？',
    p_answer: 'プロフィールから通知設定を開きます。',
  }]]);
});
