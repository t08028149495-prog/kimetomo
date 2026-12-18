import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parseHTML } from 'linkedom';

function chatFixture({ lite = false, store = new Map(), sources, notification, member, feedbackTicket, respond, answer = 'DMに写真は添付できません。<script>bad()</script>' } = {}) {
  const { window } = parseHTML('<html><body class="km-nav-ready"><div id="km-ai-faq-home"></div></body></html>');
  const calls = [];
  const reports = [];
  const copied = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'test-token' } } }) },
    rpc: async (name, payload) => { reports.push([name, { ...payload }]); return { error: null }; },
  };
  if (member) client.from = member;
  let account = 'member';
  window.kmFaqSession = () => ({ client, user: { id: account } });
  window.kmLite = { ready: true, on: lite };
  if (notification) {
    window.Notification = { permission: notification };
    window.PushManager = function () {};
    window.navigator.serviceWorker = { getRegistration: async () => ({ pushManager: { getSubscription: async () => null } }) };
  }
  const localStorage = { getItem: key => store.get(key) ?? null, setItem: (k, v) => store.set(k, v), removeItem: key => store.delete(key), get length() { return store.size; }, key: i => [...store.keys()][i] };
  const context = vm.createContext({ window, document: window.document, MutationObserver: window.MutationObserver,
    localStorage, location: { origin: 'https://kimetomo.com', search: '' }, URL, URLSearchParams, Event: window.Event, AbortController, AbortSignal, TextDecoder, console,
    crypto: { randomUUID }, confirm: () => true, navigator: { clipboard: { writeText: async text => copied.push(text) } },
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      if (respond) return respond(url, init, calls);
      if (calls.at(-1).body.saveContinuation) return Response.json({ status: 'continuation', note: '週末の釣りに向けて、持ち物を相談したい。' });
      return Response.json({ status: 'chatted', answer, sources, feedbackTicket });
    },
  });
  for (const name of ['ai-settings.js', 'ai-member.js', 'ai-faq.js']) {
    vm.runInContext(fs.readFileSync(new URL('../../js/' + name, import.meta.url), 'utf8'), context);
  }
  const submit = async form => { form.dispatchEvent(new window.Event('submit', { cancelable: true })); await new Promise(resolve => setTimeout(resolve, 10)); };
  const doc = window.document;
  const dialog = doc.querySelector('.km-ai-conversations');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  const form = doc.querySelector('[data-personal-chat] form');
  const input = form.querySelector('textarea');
  const send = async message => { input.value = message; await submit(form); };
  return { window, doc, submit, form, input, calls, reports, send, store, copied, signIn(id) { account = id; } };
}

test('fills the daily example without sending or replacing an existing message', async () => {
  const f = chatFixture();
  const example = f.doc.querySelector('[data-chat-example]');
  assert.equal(example.tagName, 'BUTTON');
  assert.equal(example.disabled, false);
  example.click();
  assert.equal(f.input.value, example.dataset.prompt);
  assert.equal(f.calls.length, 0);
  f.input.value = '自分の文章';
  f.input.dispatchEvent(new f.window.Event('input'));
  example.click();
  assert.equal(f.input.value, '自分の文章');
  assert.equal(f.calls.length, 0);
  f.input.value = '';
  f.input.dispatchEvent(new f.window.Event('input'));
  assert.equal(example.disabled, false);
});

test('records a valid submission even when the reply is handled without the model', async t => {
  const f = chatFixture();
  let sends = 0;
  f.window.kmAiEngagement = { recordMessage: () => { sends++; } };
  t.after(() => { delete f.window.kmAiEngagement; });
  await f.send('');
  await f.send('a'.repeat(1201));
  assert.equal(sends, 0);
  await f.send('通報したい');
  assert.equal(f.calls.length, 0);
  assert.equal(sends, 1);
  await f.send('こんにちは');
  assert.equal(f.calls.length, 1);
  assert.equal(sends, 2);
});

test('only shares the rating and ticket when a user chooses to rate the latest answer', async () => {
  const f = chatFixture({ feedbackTicket: 'signed-ticket' });
  const rating = f.doc.querySelector('[data-chat-rating]');
  assert.equal(rating.hidden, true);
  await f.send('アンケートの作り方を教えて');
  assert.equal(f.calls.length, 1);
  assert.equal(rating.hidden, false);
  const helpful = rating.querySelector('[data-helpful="yes"]');
  helpful.click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(f.calls.length, 2);
  assert.match(f.calls[1].url, /\/feedback$/);
  assert.deepEqual(f.calls[1].body, { ticket: 'signed-ticket', helpful: true });
  assert.equal(helpful.disabled, true);
  assert.equal([...f.store.values()].some(value => value.includes('signed-ticket')), false);
  f.signIn('another-account');
  f.window.dispatchEvent(new f.window.Event('km-lite-result'));
  assert.equal(rating.hidden, true);
});

test('opens reporting from chat without sending the link to the model', async () => {
  const f = chatFixture();
  const link = 'https://kimetomo.com/?post=00000000-0000-4000-8000-000000000001';
  const reports = [];
  f.window.kmReportPostFromChat = async (...args) => { reports.push(args); return ''; };
  await f.send(link + ' を通報したい');
  assert.equal(f.calls.length, 0);
  assert.equal(reports.length, 0);
  assert.equal(f.doc.querySelector('input[aria-label="通報する投稿のリンク"]').value, link);
  [...f.doc.querySelectorAll('.km-ai-faq-controls button')].find(b => b.textContent === '通報内容を入力').click();
  assert.deepEqual(reports, [[link, 'member']]);
});

test('writes an explicit setting to the same account only after clicking save', async () => {
  const f = chatFixture();
  const updates = [];
  f.window.kmAiSafetyChange = async (...args) => { updates.push(args); return true; };
  await f.send('DMは自分から送った相手だけにして');
  const save = f.doc.querySelector('.km-ai-faq-controls button');
  assert.ok(save);
  assert.deepEqual(updates, []);
  assert.deepEqual(f.calls, []);
  save.click();
  save.click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(updates, [['member', 'dm_policy', 'known']]);
  assert.match(f.doc.querySelector('.km-ai-transcript').textContent, /保存しました/);
  assert.equal(f.store.size, 0);
});

test('cancels a pending change and discards it on account change', async () => {
  const f = chatFixture();
  let calls = 0;
  f.window.kmAiPushKindChange = async () => { calls++; return true; };
  await f.send('DMのプッシュ通知をオフにして');
  const [save, cancel] = f.doc.querySelectorAll('.km-ai-faq-controls button');
  cancel.click();
  save.click();
  await f.send('DMのプッシュ通知をオフにして');
  const newSave = f.doc.querySelector('.km-ai-faq-controls button');
  f.signIn('other');
  newSave.click();
  assert.equal(calls, 0);
  assert.equal(f.doc.querySelector('.km-ai-faq-controls'), null);
});

test('sensitive settings stay out of AI requests and the transcript', async () => {
  const f = chatFixture();
  await f.send('メールアドレスをsample@example.invalidに変えて');
  assert.equal(f.calls.length, 0);
  assert.doesNotMatch(f.doc.querySelector('.km-ai-transcript').textContent, /sample@/);
  assert.ok(f.doc.querySelector('.km-ai-transcript a[href="./?tab=profile&aiHelp=email"]'));
});

test('recognizes profile and notification options using the same setting values as the app', () => {
  const f = chatFixture();
  const fields = f.doc.createElement('div');
  fields.innerHTML = '<select id="my-profile-pref"><option value="大阪府">大阪府</option></select>'
    + '<select id="my-profile-age"><option value="26-30">26〜30歳</option></select>';
  f.doc.body.append(fields);
  const { interpret } = f.window.kmAiSettings;
  for (const [input, adapter, key, value] of [
    ['表示名を『たろう』に変えて', 'profile', 'display_name', 'たろう'],
    ['自己紹介を消して', 'profile', 'bio', ''],
    ['地域を大阪府にして', 'profile', 'prefecture', '大阪府'],
    ['年齢を30歳にして', 'profile', 'age_range', '26-30'],
    ['性別を表示しないで', 'safety', 'gender_hidden', true],
    ['ロック画面に名前を出さない設定をオンにして', 'pushKind', 'discreet', true],
    ['グループチャットの返信の通知をオフにして', 'pushKind', 'chat_reply', false],
    ['メール通知をオフにして', 'email', 'both', false],
    ['この端末の通知をオンにして', 'device', '', true],
  ]) {
    const result = interpret(input);
    assert.ok(result?.change, input);
    assert.equal(result.adapter, adapter, input);
    assert.equal(result.key, key, input);
    assert.equal(result.value, value, input);
  }
  assert.equal(interpret('DMに写真を送れる？'), undefined);
  assert.equal(interpret('他の人の表示名をたろうに変えて'), undefined);
});

test('answers a settings question on the device and offers only its corresponding link', async () => {
  const { doc, send, calls } = chatFixture({ lite: true, notification: 'denied' });
  assert.equal(doc.querySelector('.km-ai-transcript a'), null);
  await send('スマホの通知が来ない。どこを見たらいい？');
  assert.match(doc.querySelector('.km-ai-reply').textContent, /通知が許可されていません/);
  assert.ok(doc.querySelector('.km-ai-transcript a[href="./?tab=profile&aiHelp=push"]'));
  await send('DMの受信設定はどこ？');
  assert.ok(doc.querySelector('.km-ai-transcript a[href="./?tab=profile&aiHelp=dm"]'));
  assert.equal(calls.length, 0);
});

test('one chat form handles support questions, follow-ups and casual messages', async () => {
  const { doc, submit, form, input, calls, reports } = chatFixture({ lite: true });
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
  assert.match(feedback.querySelector('[data-chat-suggestion-status]').textContent, /受け付けました/);
  assert.equal(feedbackInput.value, '');
});

test('learns explicit preferences, while requests for today and this reply stay temporary', async () => {
  const f = chatFixture();
  await f.send('敬語でお願いします');
  await f.send('最近、釣りにハマってる');
  await f.send('返事は短めで');
  await f.send('これからも、まず聞いてほしい');
  assert.deepEqual(f.calls.at(-1).body.preferences, { tone: 'polite', length: 'short', approach: 'listen', interests: [] });
  await f.send('釣りの話をしよう');
  assert.deepEqual(f.calls.at(-1).body.preferences.interests, ['釣り']);
  await f.send('今日はアドバイスがほしい');
  await f.send('少し困っている');
  assert.equal(f.calls.at(-1).body.preferences.approach, 'advice');
  await f.send('今回だけ詳しく教えて');
  assert.equal(f.calls.at(-1).body.preferences.length, 'detailed');
  await f.send('ほかにも話したい');
  assert.equal(f.calls.at(-1).body.preferences.length, 'short');

  const reopened = chatFixture({ store: f.store });
  await reopened.send('また相談したい');
  assert.deepEqual(reopened.calls.at(-1).body.preferences, { tone: 'polite', length: 'short', approach: 'listen', interests: [] });
  await reopened.send('好みを忘れて');
  await reopened.send('釣りに行こうかな');
  assert.deepEqual(reopened.calls.at(-1).body.preferences, { interests: [] });
});

test('uses an explicitly saved note only when asked to resume it, and can delete it from chat', async () => {
  const f = chatFixture();
  await f.send('週末の釣りの持ち物を相談したい');
  await f.send('この話、次も続けたい');
  assert.equal(f.calls.at(-1).body.saveContinuation, true);
  assert.equal(f.calls.at(-1).body.history[0].user, '週末の釣りの持ち物を相談したい');
  assert.match(f.doc.querySelector('.km-ai-transcript').textContent, /メモを残したよ/);

  const reopened = chatFixture({ store: f.store });
  assert.match(reopened.doc.querySelector('[data-continuation-hint]').textContent, /前の相談の続き/);
  await reopened.send('こんにちは');
  assert.equal(reopened.calls.at(-1).body.continuation, undefined);
  assert.equal(reopened.calls.at(-1).body.history.some(turn => turn.assistant.includes('メモを残したよ')), false);
  await reopened.send('続きのメモを見せて');
  assert.equal(reopened.calls.length, 1);
  assert.match(reopened.doc.querySelector('.km-ai-transcript').textContent, /1番 週末の釣り/);
  await reopened.send('前の相談の続き');
  assert.match(reopened.calls.at(-1).body.continuation, /週末の釣り/);
  await reopened.send('続きのメモを全部消して');
  await reopened.send('前の話の続き');
  assert.equal(reopened.calls.length, 2);
  assert.match(reopened.doc.querySelector('.km-ai-transcript').textContent, /メモは見つからなかった/);
});

test('lightweight mode keeps conversational preferences in memory and does not save notes', async () => {
  const f = chatFixture({ lite: true });
  await f.send('今日は聞いてほしい');
  assert.equal(f.calls.at(-1).body.preferences.approach, 'listen');
  await f.send('もう少し話したい');
  assert.equal(f.calls.at(-1).body.preferences.approach, 'listen');
  await f.send('この話、次も続けたい');
  assert.equal(f.calls.length, 2);
  assert.equal(f.store.size, 0);
  assert.match(f.doc.querySelector('.km-ai-transcript').textContent, /メモを保存できない/);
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

test('renders validated sources as text links and retains them with saved chat', async () => {
  const sources = [
    { title: '<b>大阪の公式案内</b>', url: 'https://events.example/osaka' },
    { title: '無効', url: 'javascript:alert(1)' },
  ];
  const f = chatFixture({ sources });
  await f.send('週末の大阪のイベントを調べて');
  for (const doc of [f.doc, chatFixture({ store: f.store }).doc]) {
    const links = doc.querySelectorAll('.km-ai-transcript a');
    assert.equal(links.length, 1);
    assert.equal(links[0].href, 'https://events.example/osaka');
    assert.equal(links[0].rel, 'noopener noreferrer');
    assert.match(links[0].textContent, /<b>大阪の公式案内<\/b>/);
    assert.equal(links[0].querySelector('b'), null);
  }
});

test('moves a draft only to the composer that opened chat and never submits', async () => {
  const f = chatFixture({ answer: 'この文案はどう？\n【文案】\nありがとう、また話そう。' });
  const composer = f.doc.createElement('textarea');
  composer.value = '';
  composer.maxLength = 1000;
  let opened = 0, closed = 0, changed = 0;
  composer.addEventListener('input', () => changed++);
  await f.send('DMの文案を作って。');
  const apply = () => [...f.doc.querySelectorAll('.km-ai-transcript button')].find(button => button.textContent === '入力欄に戻す');
  assert.equal(apply(), undefined);
  const target = { kind: 'dm', input: composer, open: () => opened++, close: () => closed++, valid: () => true };
  f.window.kmStartAiDraft(target);
  await f.submit(f.form);
  assert.ok(apply());
  assert.equal(opened, 1);
  assert.equal(composer.value, '');
  apply().click();
  assert.equal(composer.value, 'ありがとう、また話そう。');
  assert.equal(changed, 1);
  assert.equal(closed, 1);

  composer.value = '';
  f.window.kmStartAiDraft(target);
  await f.submit(f.form);
  const stale = apply();
  f.signIn('another-member');
  stale.click();
  assert.equal(composer.value, '');
  assert.equal(closed, 1);
});

test('uses the profile draft prompt and returns a reviewed self-introduction to its field', async () => {
  const f = chatFixture({ answer: 'こちらをどうぞ。\n【文案】\n散歩が好きです。よろしくお願いします。' });
  const composer = f.doc.createElement('textarea');
  composer.value = '';
  composer.maxLength = 200;
  let closed = false;
  f.window.kmStartAiDraft({ kind: 'profile', input: composer, open() {}, close() { closed = true; }, valid: () => true });
  assert.match(f.input.value, /自己紹介.*200文字/);
  assert.equal(f.calls.length, 0);
  await f.submit(f.form);
  const apply = [...f.doc.querySelectorAll('.km-ai-transcript button')].find(button => button.textContent === '入力欄に戻す');
  assert.equal(composer.value, '');
  apply.click();
  assert.equal(composer.value, '散歩が好きです。よろしくお願いします。');
  assert.equal(closed, true);
});

test('saved-post lookup matches a natural phrase and does not return hidden authors', async () => {
  const f = chatFixture();
  const { window } = f;
  window.current = { id: 'member' };
  window.kmIsMuted = id => id === 'muted';
  vm.runInNewContext(fs.readFileSync(new URL('../../js/saved-posts.js', import.meta.url), 'utf8'), { window });
  const rows = [
    { post: { id: 'shown', body: '近所の散歩コースを歩いてきました。', author_id: 'visible' } },
    { post: { id: 'hidden', body: '夜の散歩コース', author_id: 'muted' } },
    { post: { id: 'unrelated', body: 'オムライスを作りました。', author_id: 'other' } },
  ];
  const db = {
    from(name) {
      assert.equal(name, 'kimetomo_saved_posts');
      return new Proxy({}, {
        get: (_, method) => method === 'range' ? async () => ({ data: rows, error: null }) : () => db.from(name),
      });
    },
  };
  const { query, find } = window.kmSavedPosts;
  assert.equal(query('前に保存した、夜の散歩コースの投稿を開いて'), '夜の散歩コース');
  const results = await find(db, 'member', query('前に保存した、夜の散歩コースの投稿を開いて'));
  assert.deepEqual(Array.from(results, post => post.id), ['shown']);
});

test('checks the signed-in member’s settings and notification counts locally', async () => {
  const calls = [];
  const f = chatFixture({ member(table) {
    const query = [];
    const builder = {};
    calls.push(query);
    for (const name of ['select', 'eq', 'in', 'gte', 'lt', 'is', 'order']) {
      builder[name] = (...args) => (query.push([table, name, ...args]), builder);
    }
    builder.limit = async () => query.some(row => row[1] === 'is')
      ? { count: 1, data: [{ kind: 'dm', actor_id: '22222222-2222-2222-2222-222222222222' }] }
      : { count: 2, data: [{ kind: 'reply', ref_id: '11111111-1111-1111-1111-111111111111' }] };
    builder.maybeSingle = async () => ({ data: { dm_policy: 'known' } });
    return builder;
  } });
  assert.equal(f.window.kmAiMember.intent('DMの通知が届かない？'), undefined);
  await f.send('知らない人からDMが来る設定？');
  assert.match(f.doc.querySelector('.km-ai-transcript').textContent, /自分からDMを送った相手/);
  await f.send('昨日から私への返信ある？');
  const transcript = f.doc.querySelector('.km-ai-transcript');
  assert.match(transcript.textContent, /昨日からの返信・コメントは2件/);
  assert.match(transcript.textContent, /未読DMは1件/);
  assert.ok(transcript.querySelector('a[href="./?post=11111111-1111-1111-1111-111111111111"]'));
  assert.ok(transcript.querySelector('a[href="./dm.html?to=22222222-2222-2222-2222-222222222222"]'));
  assert.ok(calls.flat().filter(row => row[1] === 'eq').every(row => row[3] === 'member'));
  const range = calls.flat().find(row => row[1] === 'gte');
  assert.ok(range && range[3].endsWith('T15:00:00.000Z'));
  assert.equal(f.calls.length, 0);
});

test('sends older context only from the open chat until the topic changes', async () => {
  const f = chatFixture();
  for (const text of ['最初に試したことは散歩です', '二番目の話です', '三番目の話です', '四番目の話です', '五番目の話です']) await f.send(text);
  assert.equal(f.calls.at(-1).body.history.length, 3);
  assert.deepEqual(Array.from(f.calls.at(-1).body.conversationDetails), ['最初に試したことは散歩です']);
  await f.send('話題を変えたい');
  await f.send('昼ごはんの話をしよう');
  assert.equal(f.calls.at(-1).body.history.length, 0);
  assert.equal(f.calls.at(-1).body.conversationDetails, undefined);
});

test('isolates rehearsal and feedback from saved ordinary conversation', async () => {
  const f = chatFixture({ answer: '今度いっしょに出かけない？' });
  await f.send('普段の相談を始めます');
  const saved = JSON.stringify([...f.store]);
  await f.send('誘いを断る練習がしたい');
  assert.equal(f.calls.at(-1).body.practice.phase, 'start');
  assert.equal(f.calls.at(-1).body.history.length, 0);
  assert.equal(f.doc.querySelector('[data-practice-end]').hidden, false);
  await f.send('誘ってくれてありがとう。今日は難しいです。');
  assert.equal(f.calls.at(-1).body.practice.phase, 'reply');
  assert.equal(f.calls.at(-1).body.history.length, 1);
  await f.send('練習を終える');
  assert.equal(f.calls.at(-1).body.practice.phase, 'feedback');
  assert.equal(f.doc.querySelector('[data-practice-end]').hidden, true);
  assert.equal(JSON.stringify([...f.store]), saved);
  await f.send('普段の話に戻ります');
  assert.equal(f.calls.at(-1).body.history.length, 1);
  assert.equal(f.calls.at(-1).body.practice, undefined);
});

test('separate conversations keep their histories on this device and can be found, reopened and removed', async () => {
  const key = 'km-personal-ai-v1:member';
  const store = new Map([[key, JSON.stringify({ turns: [{ user: '散歩の相談', assistant: '公園はどう？' }] })]]);
  const f = chatFixture({ store });
  const transcript = f.doc.querySelector('.km-ai-transcript');
  const openHistory = () => f.doc.querySelector('[data-chat-history]').click();
  const search = f.doc.querySelector('input[type="search"]');
  const findChat = text => [...f.doc.querySelectorAll('.km-ai-chat-open')].find(button => button.textContent.includes(text));
  assert.match(transcript.textContent, /散歩の相談/);
  openHistory();
  f.doc.querySelector('[data-new-chat]').click();
  assert.equal(transcript.textContent, '');
  await f.send('仕事の相談を始めたい');
  assert.equal(f.calls[0].body.history.length, 0);
  openHistory();
  search.value = '公園';
  search.dispatchEvent(new f.window.Event('input'));
  assert.equal(f.doc.querySelectorAll('.km-ai-chat-open').length, 1);
  findChat('散歩の相談').click();
  assert.match(transcript.textContent, /散歩の相談/);
  assert.doesNotMatch(transcript.textContent, /仕事の相談/);
  await f.send('それはどこ？');
  assert.equal(f.calls[1].body.history[0].user, '散歩の相談');
  openHistory();
  const workChat = findChat('仕事の相談');
  workChat.parentElement.querySelector('.km-ai-chat-delete').click();
  assert.equal(findChat('仕事の相談'), undefined);
  assert.equal([...store.values()].some(value => value.includes('仕事の相談')), false);
  const stale = findChat('散歩の相談');
  const staleDelete = stale.parentElement.querySelector('.km-ai-chat-delete');
  f.signIn('different-member');
  f.window.dispatchEvent(new f.window.Event('km-lite-result'));
  stale.click();
  staleDelete.click();
  openHistory();
  assert.equal(f.doc.querySelectorAll('.km-ai-chat-open').length, 0);
  assert.equal(transcript.textContent, '');
  const reopened = chatFixture({ store });
  assert.match(reopened.doc.querySelector('.km-ai-transcript').textContent, /散歩の相談/);
  assert.doesNotMatch(reopened.doc.querySelector('.km-ai-transcript').textContent, /仕事の相談/);
});

test('lightweight mode clears all conversation records and creates a new session without saving', async () => {
  const f = chatFixture();
  await f.send('一つ目の会話');
  f.doc.querySelector('[data-chat-history]').click();
  f.doc.querySelector('[data-new-chat]').click();
  await f.send('二つ目の会話');
  assert.equal([...f.store.keys()].filter(key => key.includes(':chat:')).length, 1);
  f.window.kmLite.on = true;
  f.window.dispatchEvent(new f.window.Event('km-lite-result'));
  assert.equal(f.store.size, 0);
  assert.equal(f.doc.querySelector('.km-ai-transcript').textContent, '');
  await f.send('軽量設定での会話');
  f.doc.querySelector('[data-chat-history]').click();
  assert.equal(f.doc.querySelector('[data-chat-history-saved]').hidden, true);
  f.doc.querySelector('[data-new-chat]').click();
  assert.equal(f.doc.querySelector('.km-ai-transcript').textContent, '');
  await f.send('新しい相談');
  assert.equal(f.calls.at(-1).body.history.length, 0);
  assert.equal(f.store.size, 0);
});

test('restores the last selected conversation after reopening the app', async () => {
  const f = chatFixture();
  await f.send('最初の相談');
  f.doc.querySelector('[data-chat-history]').click();
  f.doc.querySelector('[data-new-chat]').click();
  await f.send('後から始めた相談');
  const reopened = chatFixture({ store: f.store });
  assert.match(reopened.doc.querySelector('.km-ai-transcript').textContent, /後から始めた相談/);
  assert.doesNotMatch(reopened.doc.querySelector('.km-ai-transcript').textContent, /最初の相談/);
});

test('stopping a reply keeps the question available and ignores a late response', async () => {
  let complete;
  let signal;
  const f = chatFixture({ respond(_url, init, calls) {
    if (calls.length > 1) return Response.json({ status: 'chatted', answer: '新しい返答' });
    signal = init.signal;
    return new Promise(resolve => { complete = resolve; });
  } });
  await f.send('長い相談を聞いてほしい');
  const stop = f.doc.querySelector('[data-chat-stop]');
  assert.equal(stop.hidden, false);
  stop.click();
  assert.equal(signal.aborted, true);
  assert.equal(stop.hidden, true);
  assert.equal(f.input.value, '長い相談を聞いてほしい');
  complete(Response.json({ status: 'chatted', answer: '遅れて届いた返事' }));
  await new Promise(resolve => setImmediate(resolve));
  assert.doesNotMatch(f.doc.querySelector('.km-ai-transcript').textContent, /遅れて届いた/);
  assert.equal(f.store.size, 0);
  await f.send('書き直しました');
  assert.match(f.doc.querySelector('.km-ai-transcript').textContent, /新しい返答/);
  assert.equal(f.calls[1].body.history.length, 0);
});

test('does not recreate a conversation deleted in another tab while waiting for a reply', async () => {
  let complete;
  const f = chatFixture({ respond(_url, _init, calls) {
    if (calls.length === 1) return Response.json({ status: 'chatted', answer: '返答' });
    return new Promise(resolve => { complete = resolve; });
  } });
  await f.send('削除する会話');
  await f.send('返信待ちの質問');
  const key = 'km-personal-ai-v1:member';
  f.store.delete(key);
  const event = new f.window.Event('storage');
  event.key = key;
  f.window.dispatchEvent(event);
  complete(Response.json({ status: 'chatted', answer: '遅れた返答' }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.input.value, '返信待ちの質問');
  assert.equal(f.store.has(key), false);
  assert.equal(f.doc.querySelector('.km-ai-transcript').textContent, '');
});

test('copies and applies only the selected draft and keeps the choices in saved history', async () => {
  const f = chatFixture({ answer: '短めと丁寧な案です。\n【文案1】また話そう！\n【文案２】\nぜひまたお話ししましょう。\n【文案終了】\nこれより後の文章はコピーしない。' });
  const composer = f.doc.createElement('textarea');
  composer.value = '';
  composer.maxLength = 1000;
  f.window.kmStartAiDraft({ kind: 'dm', input: composer, valid: () => true, open() {}, close() {} });
  await f.send('返信を2案考えて');
  const cards = [...f.doc.querySelectorAll('.km-ai-draft-option')];
  assert.equal(cards.length, 2);
  assert.equal(cards[0].querySelector('p').textContent, 'また話そう！');
  assert.equal(cards[1].querySelector('p').textContent, 'ぜひまたお話ししましょう。');
  cards[0].querySelector('button').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.copied, ['また話そう！']);
  cards[1].querySelectorAll('button')[1].click();
  assert.equal(composer.value, 'ぜひまたお話ししましょう。');
  const reopened = chatFixture({ store: f.store });
  assert.equal(reopened.doc.querySelectorAll('.km-ai-draft-option').length, 2);
  assert.equal(reopened.doc.querySelectorAll('.km-ai-draft-option button').length, 2);
});

test('does not offer to apply a multi-draft answer with an ambiguous ending', async () => {
  const f = chatFixture({ answer: '【文案1】\nありがとう！\n\n【文案2】\nありがとうございます。\n\n出来事についてもっと話す？' });
  await f.send('2案考えて');
  assert.equal(f.doc.querySelectorAll('.km-ai-draft-option').length, 0);
  assert.equal(f.doc.querySelectorAll('.km-ai-transcript button').length, 0);
  assert.match(f.doc.querySelector('.km-ai-transcript').textContent, /ありがとうございます/);
});

test('a full post can be brought to chat and the relevant older message stays in the open conversation', async () => {
  const f = chatFixture();
  const composer = f.doc.createElement('textarea');
  composer.value = '長い原稿'.repeat(250);
  f.window.kmStartAiDraft({ kind: 'post', input: composer, valid: () => true, open() {}, close() {} });
  assert.ok(f.input.value.endsWith(composer.value));
  assert.equal(f.input.getAttribute('maxlength'), '1200');
  await f.submit(f.form);
  assert.ok(f.calls[0].body.message.endsWith(composer.value));
  f.window.kmEndAiDraft();
  for (const text of ['釣り道具を買いました', '家の話', '料理の話', '映画の話', '本の話', '犬の話', '散歩の話']) await f.send(text);
  await f.send('釣り道具について続けたい');
  assert.ok(f.calls.at(-1).body.conversationDetails.includes('釣り道具を買いました'));
});
