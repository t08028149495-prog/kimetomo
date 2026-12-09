import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

test('one chat form handles support questions, follow-ups and casual messages', async () => {
  const { window } = parseHTML('<html><body class="km-nav-ready"><div id="km-ai-faq-home"></div></body></html>');
  const calls = [];
  const client = { auth: { getSession: async () => ({ data: { session: { access_token: 'test-token' } } }) } };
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
  assert.equal(doc.querySelectorAll('#km-ai-faq-home form').length, 1);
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
});
