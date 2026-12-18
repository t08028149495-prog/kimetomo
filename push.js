// キメ友SNS: Push通知の購読（オン／オフ）
(function () {
  const button = document.getElementById('kimetomo-push-button');
  const status = document.getElementById('kimetomo-push-status');
  const badge = document.getElementById('km-push-badge');
  if (!button || !status) return;

  const TABLE = 'kimetomo_push_subscriptions';
  let client = null;

  function show(text) { status.textContent = text; }

  function getClient() {
    if (client) return client;
    let cfg = null;
    try { cfg = JSON.parse(localStorage.getItem('kimetomo_supabase') || 'null'); } catch { cfg = null; }
    if (!cfg || !window.supabase) return null;
    client = window.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    return client;
  }

  function keyToBytes(base64) {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }

  function supported() {
    return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
  }

  function isIos() {
    return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  const android = /Android/i.test(navigator.userAgent);

  function permissionHelp() {
    if (isIos()) return '端末の「設定」→「通知」で、キメ友SNSの通知を許可してください。';
    if (android) return 'Chromeのサイト設定と、端末の「設定」→「通知」でChromeの通知を確認してください。';
    return 'ブラウザのアドレスバーの左にあるサイト情報から「通知」を「許可」にしてください。';
  }

  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  }

  // 今の鍵（vapid-public.js）で作った登録かどうか
  function sameKey(sub) {
    const k = sub && sub.options && sub.options.applicationServerKey;
    if (!k) return true;
    const a = new Uint8Array(k), b = keyToBytes(window.KIMETOMO_VAPID_PUBLIC_KEY);
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }

  // 鍵を作り直したときは、古い鍵の登録を消して、新しい鍵でそっと登録し直す（許可は済んでいるので確認は出ない）
  async function currentSubscription() {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub || sameKey(sub)) return sub;
    const sb = getClient();
    if (sb) await sb.from(TABLE).delete().eq('endpoint', sub.endpoint).then(() => {}, () => {});
    await sub.unsubscribe().catch(() => {});
    try { localStorage.removeItem('km-push-sync'); } catch {}
    if (Notification.permission !== 'granted') return null;
    return reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyToBytes(window.KIMETOMO_VAPID_PUBLIC_KEY)
    }).catch(() => null);
  }

  async function refresh() {
    if (!supported()) {
      button.disabled = true;
      if (badge) badge.textContent = isIos() && !isStandalone() ? '設定が必要' : '未対応';
      show(isIos() && !isStandalone()
        ? 'iPhoneでは、Safariの共有ボタン →「ホーム画面に追加」から開くと通知を使えます。'
        : 'この環境では通知を使えません。');
      return;
    }
    const sub = await currentSubscription();
    const on = !!sub && Notification.permission === 'granted';
    button.textContent = on ? '🔕 通知をオフにする' : '🔔 通知をオンにする';
    button.dataset.on = on ? '1' : '';
    if (badge) badge.textContent = on ? 'オン' : Notification.permission === 'denied' ? 'ブロック中' : 'オフ';
    show(on ? '通知はオンです。' : Notification.permission === 'denied'
      ? '通知がブロックされています。' + permissionHelp() : '通知はオフです。');
  }

  async function turnOn(expectedUser, permissionRequest) {
    const sb = getClient();
    if (!sb) { show('先にログインしてください。'); return; }
    const { data: { user } } = await sb.auth.getUser();
    if (!user || (expectedUser && user.id !== expectedUser)) { show('先にログインしてください。'); return; }

    const permission = await (permissionRequest || Notification.requestPermission());
    if (permission !== 'granted') return permission;

    const reg = await navigator.serviceWorker.ready;
    const sub = (await currentSubscription()) ||
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyToBytes(window.KIMETOMO_VAPID_PUBLIC_KEY)
      }));

    if (expectedUser && (await sb.auth.getSession()).data.session?.user?.id !== expectedUser) return;

    const { error } = await saveSub(sb, user.id, sub);
    if (error) throw error;
    return 'granted';
  }

  // 登録をサーバーに保存する。この端末の登録が前のアカウントのまま残っていると保存できないので、
  // そのときは1回だけ登録を作り直す（2段階認証の入力前の失敗では作り直さない）
  async function saveSub(sb, uid, sub) {
    const save = s => {
      const json = s.toJSON();
      return sb.from(TABLE).upsert({
        user_id: uid,
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth
      }, { onConflict: 'endpoint' });
    };
    const { error } = await save(sub);
    const msg = error?.message || '';
    if (!error || error.code !== '42501' || !/USING expression/i.test(msg) || /mfa/i.test(msg)) return { sub, error };
    await sub.unsubscribe().catch(() => {});
    try { localStorage.removeItem('km-push-sync'); } catch {}
    try {
      const reg = await navigator.serviceWorker.ready;
      const fresh = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyToBytes(window.KIMETOMO_VAPID_PUBLIC_KEY)
      });
      return { sub: fresh, error: (await save(fresh)).error };
    } catch (e) {
      return { sub: null, error: e };
    }
  }

  // ログアウトするとき（js/app.js）：この端末の通知を止める
  window.kmPushOff = async function () {
    if (!supported()) return;
    // ready は Service Worker が無いと終わらないので使わない
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    const sb = getClient();
    try { localStorage.removeItem('km-push-sync'); } catch {}
    const revoke = sb?.from(TABLE).delete().eq('endpoint', sub.endpoint).then(() => {}, () => {});
    await Promise.all([revoke, sub.unsubscribe().catch(() => {})]);
    refresh().catch(() => {}); // 画面の表示も「オフ」にする（待たない）
  };

  async function turnOff(uid) {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return true;
    const sb = getClient();
    if (uid && (!sb || (await sb.auth.getSession()).data.session?.user?.id !== uid)) return false;
    if (sb) {
      let deletion = sb.from(TABLE).delete().eq('endpoint', sub.endpoint);
      if (uid) deletion = deletion.eq('user_id', uid);
      const {error}=await deletion;
      if (error) throw error;
    }
    await sub.unsubscribe();
    try { localStorage.removeItem('km-push-sync'); } catch {}
    return true;
  }

  window.kmAiDevicePushChange = async (uid, on) => {
    if (!uid || typeof on !== 'boolean' || !supported() || button.disabled) return false;
    button.disabled = true;
    try {
      if (!on) return await turnOff(uid);
      // ブラウザーの許可ダイアログは確認ボタンを押した直後に開く。
      const permission = Notification.permission === 'default' ? Notification.requestPermission() : undefined;
      if (permission) void Promise.resolve(permission).catch(() => {});
      return (await turnOn(uid, permission || Promise.resolve(Notification.permission))) === 'granted';
    } finally {
      button.disabled = false;
      void refresh().catch(() => {});
    }
  };

  button.addEventListener('click', async () => {
    button.disabled = true;
    let permission;
    try {
      if (button.dataset.on) await turnOff(); else permission = await turnOn();
    } catch (error) {
      console.error('Push setup failed', error);
      show('通知の設定に失敗しました。時間をおいてもう一度お試しください。');
      button.disabled = false;
      return;
    }
    button.disabled = false;
    await refresh();
    if (permission === 'default') show('通知はオフのままです。オンにする時はもう一度お試しください。');
    nudge().catch(() => {});
  });

  const help = document.getElementById('km-push-help-device')?.closest('details');
  const helpDevice = document.getElementById('km-push-help-device');
  if (helpDevice) {
    const guides = ['ios', 'android', 'desktop'].map(
      device => [device, document.getElementById('km-push-help-' + device)]
    );
    const showDeviceGuide = () => {
      for (const [device, guide] of guides) {
        if (guide) guide.hidden = device !== helpDevice.value;
      }
    };
    helpDevice.value = isIos() ? 'ios' : android ? 'android' : 'desktop';
    showDeviceGuide();
    helpDevice.addEventListener('change', showDeviceGuide);
  }

  // 通知がオンの端末は、開いたときに登録をそっと送り直す（サーバー側で消えていても自動で戻る）
  // 同じ人・同じ端末なら 6 時間に 1 回だけ（通信を増やしすぎないため）
  async function resync() {
    if (!supported() || Notification.permission !== 'granted') return;
    const sub = await currentSubscription();
    if (!sub) return;
    const sb = getClient();
    if (!sb) return;
    const { data: { session } } = await sb.auth.getSession();
    const uid = session?.user?.id;
    if (!uid) return;
    const json = sub.toJSON();
    const KEY = 'km-push-sync';
    try {
      const last = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (last && last.u === uid && last.e === json.endpoint && Date.now() - last.at < 6 * 3600e3) return;
    } catch {}
    const { sub: saved, error } = await saveSub(sb, uid, sub);
    if (!error) { try { localStorage.setItem(KEY, JSON.stringify({ u: uid, e: saved.endpoint, at: Date.now() })); } catch {} }
    else await refresh().catch(() => {});
  }

  // まだ通知をオンにしていない人に、タイムラインの上で「オンにする」をすすめる
  // - 通知が使える端末だけ（iPhone の Safari のままの人は「📲 アプリとして入れる」の案内が出る）
  // - 一度「許可しない」にした人には出さない（アプリの中からは直せないため）
  // - 「あとで」で 7 日間出さない
  const NUDGE_KEY = 'km-push-nudge-until';
  async function nudge() {
    const old = document.getElementById('km-push-nudge');
    if (!supported() || Notification.permission === 'denied') { old?.remove(); return; }
    const sub = await currentSubscription();
    if (sub && Notification.permission === 'granted') { old?.remove(); return; }
    try { if (Date.now() < Number(localStorage.getItem(NUDGE_KEY) || 0)) return; } catch {}
    if (old) return;
    const place = document.getElementById('km-pin') || document.getElementById('timeline-feed');
    if (!place) return;
    const box = document.createElement('div');
    box.id = 'km-push-nudge';
    box.className = 'km-install km-push-nudge';
    const text = document.createElement('span');
    text.textContent = '🔔 通知をオンにすると、コメント・返信や個人チャットがすぐ届きます';
    const btns = document.createElement('div');
    btns.className = 'km-install-btns';
    const on = document.createElement('button');
    on.type = 'button';
    on.textContent = 'オンにする';
    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'ghost';
    later.textContent = 'あとで';
    later.onclick = () => {
      try { localStorage.setItem(NUDGE_KEY, String(Date.now() + 7 * 864e5)); } catch {}
      box.remove();
    };
    on.onclick = async () => {
      on.disabled = later.disabled = true;
      try {
        await turnOn();
      } catch (error) {
        console.error('Push setup failed', error);
      }
      await refresh().catch(() => {});
      if (button.dataset.on) {
        text.textContent = '✅ 通知をオンにしました';
        btns.remove();
        setTimeout(() => box.remove(), 3000);
      } else if (Notification.permission === 'denied') {
        text.textContent = '通知が許可されませんでした。' + permissionHelp();
        btns.remove();
        try { localStorage.setItem(NUDGE_KEY, String(Date.now() + 30 * 864e5)); } catch {}
      } else {
        on.disabled = later.disabled = false;
      }
    };
    btns.append(on, later);
    box.append(text, btns);
    if (place.id === 'km-pin') place.after(box); else place.before(box);
  }

  refresh()
    .then(() => { if (help && (!supported() || Notification.permission === 'denied')) help.open = true; })
    .then(() => resync())
    .then(() => nudge())
    .catch(error => console.error('Push status failed', error));
})();
