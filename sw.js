/* 新しい sw.js は、開いている画面を閉じるのを待たずにすぐ使う */
self.addEventListener('install', () => self.skipWaiting());
// 旧バージョンが保存した写真を消してから、既に開いている画面にも新しい設定を適用する。
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await caches.delete('km-img-v1').catch(error => console.warn('写真キャッシュの削除:', error));
    await self.clients.claim();
  })());
});

const KM_PRIVATE_IMAGE = /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/sign\/(kimetomo-profile-avatars|kimetomo-post-images|circle-private-media)\//;
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !KM_PRIVATE_IMAGE.test(req.url)) return;
  event.respondWith(fetch(req, { cache: 'no-store' }));
});

self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'キメ友SNS', body: '新しい通知があります' };
  }

  event.waitUntil(
    self.registration.showNotification(
      data.title || 'キメ友SNS',
      {
        body: data.body || '新しい通知があります',
        icon: './icon-192.png',
        badge: './icon-192.png',
        ...(typeof data.tag === 'string' ? { tag: data.tag } : {}),
        data: { url: data.url || './' }
      }
    )
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil((async () => {
    // すでに開いているキメ友があれば、それを前に出して移動する
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
        try {
          await client.focus();
          if ('navigate' in client) await client.navigate(target);
          return;
        } catch (e) {
          break;
        }
      }
    }
    return clients.openWindow(target);
  })());
});
