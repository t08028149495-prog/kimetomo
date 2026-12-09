import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

test('both input forms use Cloudflare, help retains follow-up context and renders answers as text', async () => {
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
  doc.querySelector('[data-help-search] input').value = 'DMに写真を送れる？';
  await submit(doc.querySelector('[data-help-search]'));
  assert.match(doc.querySelector('[data-help-answer]').textContent, /DMに写真/);
  assert.equal(doc.querySelector('[data-help-answer] script'), null);
  doc.querySelector('[data-help-search] input').value = 'どうすればいい？';
  await submit(doc.querySelector('[data-help-search]'));
  assert.equal(calls[1].body.history[0].user, 'DMに写真を送れる？');
  doc.querySelector('[data-personal-chat] textarea').value = '今日は疲れた';
  await submit(doc.querySelector('[data-personal-chat] form'));
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.url.startsWith('https://kimetomo-ai-chat.')));
  assert.equal(calls[0].body.mode, 'help');
  assert.match(doc.querySelector('.km-ai-transcript').textContent, /キメ友AI/);
});
