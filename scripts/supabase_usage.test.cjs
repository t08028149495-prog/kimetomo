const { strict: assert } = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '..', 'js', name), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

test('visible avatars share one private request and an older avatar falls back to its original', async () => {
  let onIntersection;
  let owner = 'alice';
  let now = Date.now();
  let savings = false;
  let forced = false;
  let releaseDownload;
  const downloads = [];
  const revoked = [];
  const timers = [];
  const window = {};
  const context = {
    window,
    document: { documentElement: {}, addEventListener() {} },
    localStorage: { removeItem() {} },
    Date: class extends Date { static now() { return now; } },
    MutationObserver: class { observe() {} },
    IntersectionObserver: class {
      constructor(callback) { onIntersection = callback; }
      observe() {}
      unobserve() {}
    },
    URL: {
      createObjectURL: () => 'blob:avatar',
      revokeObjectURL: url => revoked.push(url),
    },
    setTimeout: (_, delay) => timers.push(delay),
    clearTimeout() {},
  };
  vm.runInNewContext(source('device-cache.js'), context);
  const api = { from() {
    return { select() { return this; },
      async in() { return { data: [
        { key: 'avatar_egress_savings', value: String(savings) },
        { key: 'avatar_egress_force', value: String(forced) },
      ] }; } };
  }, storage: { from(bucket) {
    assert.equal(bucket, 'kimetomo-profile-avatars');
    return { async download(object, _, options) {
      downloads.push(object);
      assert.equal(options.cache, 'no-store');
      if (object === 'bob/auto.jpg.small.webp') return { data: { size: 10 } };
      if (object === 'bob/legacy.jpg.small.webp') return { error: { status: 400, statusCode: 'NoSuchKey' } };
      if (object.endsWith('.webp')) return { error: { statusCode: '404' } };
      if (object.includes('pending')) return new Promise(resolve => { releaseDownload = resolve; });
      return { data: { size: 10 } };
    } };
  } } };
  const image = (object, fallback = () => assert.fail('Unexpected fallback'), options) => {
    const node = { dataset: {}, isConnected: true };
    window.kmDC.paintAvatar(node, api, () => owner, object, fallback, options);
    return node;
  };
  const a = image('alice/original.jpg');
  const b = image('alice/original.jpg');
  assert.equal(downloads.length, 0);
  onIntersection([{ target: a, isIntersecting: true }, { target: b, isIntersecting: true }]);
  await settle();
  assert.deepEqual(downloads, ['alice/original.jpg.small.webp', 'alice/original.jpg']);
  assert.equal(a.src, 'blob:avatar');
  assert.equal(b.src, a.src);

  const pending = image('alice/pending.jpg');
  onIntersection([{ target: pending, isIntersecting: true }]);
  await settle();
  window.kmDC.clearAll();
  owner = 'bob';
  releaseDownload({ data: { size: 10 } });
  await settle();
  assert.equal(pending.src, undefined);
  assert.deepEqual(revoked, ['blob:avatar']);

  forced = true;
  now += 6 * 60000;
  let initialShown = false;
  const list = image('bob/list.jpg', () => { initialShown = true; });
  const profile = image('bob/profile.jpg', undefined, { profile: true });
  onIntersection([{ target: list, isIntersecting: true }, { target: profile, isIntersecting: true }]);
  await settle();
  assert.equal(initialShown, true);
  assert.equal(profile.src, 'blob:avatar');
  assert.equal(downloads.some(object => object.includes('/list.jpg')), false);
  const count = downloads.length;
  const [one, two] = await Promise.all([
    window.kmDC.originalAvatar(api, owner, 'bob/full.jpg'),
    window.kmDC.originalAvatar(api, owner, 'bob/full.jpg'),
  ]);
  assert.equal(one, two);
  assert.deepEqual(downloads.slice(count), ['bob/full.jpg']);
  window.kmDC.clearAvatars();
  await window.kmDC.originalAvatar(api, 'charlie', 'bob/full.jpg');
  assert.deepEqual(downloads.slice(count), ['bob/full.jpg', 'bob/full.jpg']);
  forced = false;
  savings = true;
  now += 6 * 60000;
  const auto = image('bob/auto.jpg');
  const legacy = image('bob/legacy.jpg');
  onIntersection([{ target: auto, isIntersecting: true }, { target: legacy, isIntersecting: true }]);
  await settle();
  assert.equal(auto.src, 'blob:avatar');
  assert.equal(timers.at(-1), 30 * 60000);
  assert.equal(legacy.src, 'blob:avatar');
  assert.deepEqual(downloads.slice(-3), [
    'bob/auto.jpg.small.webp', 'bob/legacy.jpg.small.webp', 'bob/legacy.jpg',
  ]);
});

test('private video downloads are shared, expire and cannot cross account changes', async () => {
  const window = {};
  const timers = [];
  vm.runInNewContext(source('device-cache.js'), {
    window, AbortController,
    document: { documentElement: {}, addEventListener() {} },
    MutationObserver: class { observe() {} },
    setTimeout(fn, delay) { timers.push({fn, delay}); },
    clearTimeout() {},
  });
  const calls = [];
  let finish;
  const api = { storage: { from(bucket) {
    assert.equal(bucket, 'kimetomo-post-videos');
    return { download(path, _, options) {
      calls.push({path, signal: options.signal});
      return new Promise(resolve => { finish = resolve; });
    } };
  } } };
  const read = uid => window.kmDC.videoBlob(api, uid, 'post.mp4', 50);
  const first = read('alice');
  const second = read('alice');
  assert.equal(calls.length, 1);
  const data = new Blob(['video']);
  finish({data});
  assert.equal(await first, data);
  assert.equal(await second, data);
  assert.equal(await read('alice'), data);
  assert.equal(timers[0].delay, 300000);
  timers[0].fn();
  const expired = read('alice');
  const finishExpired = finish;
  const bob = read('bob');
  assert.equal(calls[1].signal.aborted, true);
  finishExpired({data});
  await assert.rejects(expired);
  finish({data});
  assert.equal(await bob, data);
  window.kmDC.clearAll();
  const retry = read('bob');
  finish({error: {status: 403}});
  await assert.rejects(retry);
  const recovered = read('bob');
  finish({data});
  assert.equal(await recovered, data);
  assert.equal(calls.length, 5);
  window.kmDC.clearVideo();
});

test('bell events merge with an in-flight unread snapshot and update it by id', async () => {
  const app = source('app.js');
  const section = app.slice(app.indexOf('let kmNotifyTimer='), app.indexOf('// 下の「DM」タブの赤い数字'));
  let resolveRead;
  let reads = 0;
  const db = {
    from() {
      reads++;
      return {
        select() { return this; }, eq() { return this; }, neq() { return this; },
        is() { return this; }, order() { return this; },
        limit() { return new Promise(resolve => { resolveRead = resolve; }); },
      };
    },
  };
  const element = { setAttribute() {}, classList: { contains: () => true, toggle() {}, add() {}, remove() {} } };
  const window = {};
  let dm = 0;
  const context = {
    client: db, window, current: { id: 'alice' }, document: {}, $: () => element,
    URLSearchParams, location: { search: '' },
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
    kmNoticeGroupKey: row => row.actor_id + row.kind, kmSetDmBadge: n => { dm = n; },
  };
  vm.runInNewContext(section + '\nkmStartNotifications();', context);
  const read = window.kmCheckUnread();
  assert.equal(window.kmCheckUnread(), read);
  const row = { id: 5, recipient_id: 'alice', kind: 'dm', actor_id: 'bob' };
  window.kmApplyLiveBell(row);
  resolveRead({ data: [row] });
  await read;
  assert.equal(dm, 1);
  window.kmApplyLiveBell({ ...row, read_at: 'now' });
  assert.equal(dm, 0);
  window.kmApplyLiveBell({ ...row, recipient_id: 'eve' });
  assert.equal(dm, 0);
  assert.equal(reads, 1);
});

test('a connected group chat reuses live IDs and queries again after connection recovery', async () => {
  const events = new Map();
  const values = new Map([['km-chat-seen-alice', '2026-12-09T00:00:00Z']]);
  const badge = { classList: { toggle() {} } };
  const button = { append() {}, addEventListener() {} };
  const window = {
    kmActiveTab: 'timeline', kmChatLiveOk: true, kmLiveChatRooms: () => ['a', 'b'],
    addEventListener: (name, listener) => events.set(name, listener),
  };
  let circuit;
  let reads = 0;
  const query = {
    select() { return this; }, in() { return this; }, gt() { return this; },
    neq() { return this; }, order() { return this; },
    async limit() { return { data: [] }; },
  };
  const topic = source('topic.js');
  vm.runInNewContext(topic.slice(topic.indexOf('/* チャットの新着バッジ')), {
    window,
    current: { id: 'alice' },
    client: { from() { reads++; return query; } },
    localStorage: { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) },
    document: {
      hidden: false, querySelector: () => button, createElement: () => badge,
      body: { classList: { contains: () => true } },
    },
    setInterval: fn => { circuit = fn; }, console,
  });
  await events.get('km-nav-ready')();
  assert.equal(reads, 1);
  const row = { id: 20, room_id: 'b', sender_id: 'bob', created_at: '2026-12-09T00:01:00Z' };
  events.get('km-live-chat')({ detail: row });
  events.get('km-live-chat')({ detail: row });
  assert.equal(badge.textContent, '1');
  circuit();
  assert.equal(reads, 1);
  await events.get('km-live-chat-ready')();
  assert.equal(reads, 2);
  assert.equal(badge.textContent, '0');
});
