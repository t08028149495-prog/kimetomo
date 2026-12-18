import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';

const script = fs.readFileSync(new URL('../../js/ai-engagement.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

function fixture({ store = new Map(), used = new Set(), initialTab = 'timeline', initialUser = 'member' } = {}) {
  const { window } = parseHTML('<html><body class="km-nav-ready"><nav class="km-bottom-nav"><button data-km-ai-entry>AIと話す</button></nav></body></html>');
  const calls = [];
  let user = initialUser;
  const client = {
    async rpc(name, args) {
      calls.push([name, args && { ...args }]);
      if (name === 'kimetomo_ai_intro_available') return { data: !used.has(user) };
      assert.equal(args.p_account, user);
      used.add(user);
      return { data: true };
    },
  };
  window.kmFaqSession = () => ({ client, user: user && { id: user } });
  const localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };
  function tab(name) {
    window.kmActiveTab = name;
    window.document.body.dataset.kmTab = name;
  }
  tab(initialTab);
  window.document.querySelector('[data-km-ai-entry]').addEventListener('click', () => tab('ai'));
  vm.runInContext(script, vm.createContext({
    window, document: window.document, MutationObserver: window.MutationObserver, localStorage, setTimeout,
  }));
  const hint = window.document.querySelector('.km-ai-intro-hint');
  const events = () => calls.filter(([name]) => name === 'kimetomo_ai_entry_record').map(([, args]) => args.p_event);
  return {
    window, hint, tab, calls, events, store, used,
    signIn(next) {
      user = next;
      window.dispatchEvent(new window.Event('km-nav-ready'));
    },
  };
}

test('shows the new-member hint, opens the real tab, and records each kind once per account and day', async () => {
  const f = fixture();
  await settle();
  assert.equal(f.hint.hidden, false);
  f.hint.querySelector('[data-try-ai]').click();
  await settle();
  assert.equal(f.window.kmActiveTab, 'ai');
  assert.equal(f.hint.hidden, true);
  assert.deepEqual(f.events(), ['tab']);
  f.window.kmAiEngagement.recordMessage();
  f.window.kmAiEngagement.recordMessage();
  await settle();
  assert.deepEqual(f.events(), ['tab', 'send']);
  const reopened = fixture({ store: f.store, used: f.used, initialTab: 'ai' });
  await settle();
  reopened.window.kmAiEngagement.recordMessage();
  assert.deepEqual(reopened.events(), []);
  reopened.tab('timeline');
  reopened.signIn('other-member');
  await settle();
  assert.equal(reopened.hint.hidden, false);
});

test('dismissal is remembered without counting it as opening or sending', async () => {
  const f = fixture();
  await settle();
  f.hint.querySelector('[data-hide-ai-hint]').click();
  await settle();
  assert.equal(f.hint.hidden, true);
  assert.deepEqual(f.events(), ['dismiss']);
  const otherDevice = fixture({ used: f.used });
  await settle();
  assert.equal(otherDevice.hint.hidden, true);
  assert.deepEqual(otherDevice.events(), []);
});

test('a direct AI URL is counted and no message or hint impression is sent to the database', async () => {
  const f = fixture({ initialTab: 'ai' });
  await settle();
  assert.equal(f.hint.hidden, true);
  assert.deepEqual(f.calls, [['kimetomo_ai_entry_record', { p_account: 'member', p_event: 'tab' }]]);
});
