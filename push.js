// キメ友SNS: Push通知の購読（オン／オフ）
(function () {
  const button = document.getElementById('kimetomo-push-button');
  const status = document.getElementById('kimetomo-push-status');
  const badge = document.getElementById('km-push-badge');
  if (!button || !status) return;

  const TABLE = 'kimetomo_push_subscriptions';
  const SYNC_KEY = 'km-push-sync';
  let savedRegistration = null;
  let signingOut = false;

  function show(text) { status.textContent = text; }

  function readSavedRegistration() {
    try { return JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); } catch { return null; }
  }

  function rememberRegistration(uid, sub) {
    savedRegistration = sub ? { u: uid, e: sub.endpoint, at: Date.now() } : null;
    try {
      if (savedRegistration) localStorage.setItem(SYNC_KEY, JSON.stringify(savedRegistration));
      else localStorage.removeItem(SYNC_KEY);
    } catch {}
  }

  function isSaved(uid, sub) {
    return !!uid && !!sub && savedRegistration?.u === uid && savedRegistration.e === sub.endpoint;
  }

  function activeUser(uid) {
    return !!uid && !signingOut && window.current?.id === uid;
  }

  function subscribe(reg) {
    return reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyToBytes(window.KIMETOMO_VAPID_PUBLIC_KEY)
    });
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

  async function refresh() {
    if (!supported()) {
      button.disabled = true;
      if (badge) badge.textContent = isIos() && !isStandalone() ? '設定が必要' : '未対応';
      show(isIos() && !isStandalone()
        ? 'iPhoneでは、Safariの共有ボタン →「ホーム画面に追加」から開くと通知を使えます。'
        : 'この環境では通知を使えません。');
      return;
    }
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    const permitted = Notification.permission === 'granted';
    const on = permitted && isSaved(window.current?.id, sub);
    const needsSync = permitted && !!sub && !on;
    button.textContent = on ? '🔕 通知をオフにする'
      : needsSync ? '🔔 通知を登録し直す' : '🔔 通知をオンにする';
    button.dataset.on = on ? '1' : '';
    if (badge) badge.textContent = on ? 'オン'
      : Notification.permission === 'denied' ? 'ブロック中' : needsSync ? '未登録' : 'オフ';
    show(on ? '通知はオンです。' : Notification.permission === 'denied'
      ? '通知がブロックされています。' + permissionHelp()
      : needsSync ? '通知の登録を完了できていません。もう一度お試しください。' : '通知はオフです。');
  }

  async function registerDevice(uid, reg, sub) {
    const sb = window.client;
    if (!sb || !activeUser(uid)) return false;
    if (sub && !sameKey(sub)) {
      await sub.unsubscribe();
      rememberRegistration(null, null);
      await sb.from(TABLE).delete().eq('endpoint', sub.endpoint);
      sub = null;
    }
    if (!activeUser(uid)) return false;
    if (!sub) sub = await subscribe(reg);
    if (!activeUser(uid)) return false;
    const { sub: saved, error } = await saveSub(sb, uid, sub, reg);
    if (error) throw error;
    if (!activeUser(uid)) return false;
    rememberRegistration(uid, saved);
    return true;
  }

  async function turnOn(uid) {
    if (!activeUser(uid) || !window.client) return;
    // iPhoneでは、ボタン操作の直後に許可を求める必要がある。
    const permission = Notification.permission === 'default'
      ? await Notification.requestPermission() : Notification.permission;
    if (permission !== 'granted' || !activeUser(uid)) return permission;
    const reg = await notificationWorker();
    const sub = await reg.pushManager.getSubscription();
    return await registerDevice(uid, reg, sub) ? 'granted' : undefined;
  }

  async function notificationWorker() {
    await window.kmPushWorkerRegistration;
    return navigator.serviceWorker.ready;
  }

  // 登録をサーバーに保存する。この端末の登録が前のアカウントのまま残っていると保存できないので、
  // そのときは1回だけ登録を作り直す（2段階認証の入力前の失敗では作り直さない）
  async function saveSub(sb, uid, sub, reg) {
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
    try {
      if (!activeUser(uid)) return { sub, error };
      await sub.unsubscribe();
      rememberRegistration(null, null);
      if (!activeUser(uid)) return { sub, error };
      const fresh = await subscribe(reg);
      if (!activeUser(uid)) return { sub: fresh, error };
      return { sub: fresh, error: (await save(fresh)).error };
    } catch (e) {
      return { sub: null, error: e };
    }
  }

  // ログアウトするとき（js/app.js）：この端末の通知を止める
  window.kmPushOff = async function () {
    signingOut = true;
    if (!supported()) return;
    rememberRegistration(null, null);
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    const revoke = window.client?.from(TABLE).delete().eq('endpoint', sub.endpoint).then(() => {}, () => {});
    await Promise.all([revoke, sub.unsubscribe().catch(() => {})]);
    refresh().catch(() => {});
  };

  async function turnOff(uid) {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    const sb = window.client;
    if (!sb || !activeUser(uid)) return false;
    if (sub) {
      const { error } = await sb.from(TABLE).delete().eq('endpoint', sub.endpoint).eq('user_id', uid);
      if (error) throw error;
      rememberRegistration(null, null);
      await sub.unsubscribe();
    } else {
      rememberRegistration(null, null);
    }
    return true;
  }

  async function change(uid, on) {
    if (typeof on !== 'boolean' || !supported() || button.disabled || !activeUser(uid)) return false;
    button.disabled = true;
    try {
      const result = on ? await turnOn(uid) : await turnOff(uid);
      await refresh();
      if (result === 'default') show('通知はオフのままです。オンにする時はもう一度お試しください。');
      return on ? result === 'granted' : result;
    } catch (error) {
      console.error('Push setup failed', error);
      await refresh().catch(() => {});
      show('通知の設定に失敗しました。時間をおいてもう一度お試しください。');
      return false;
    } finally {
      button.disabled = false;
    }
  }

  window.kmAiDevicePushChange = change;

  button.addEventListener('click', async () => {
    await change(window.current?.id, button.dataset.on !== '1');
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

  // ログインと2段階認証が終わってから、通知がオンの端末の登録を確認する。
  // 同じ人・同じ端末の保存は6時間に1回までにする。
  window.kmPushStart = async function (uid) {
    signingOut = false;
    if (!supported() || button.disabled || !activeUser(uid)) return;
    button.disabled = true;
    const last = readSavedRegistration();
    savedRegistration = null;
    try {
      if (Notification.permission === 'granted') {
        const reg = await notificationWorker();
        const sub = await reg.pushManager.getSubscription();
        if (!activeUser(uid)) return;
        if (sub && sameKey(sub) && last?.u === uid && last.e === sub.endpoint && Date.now() - last.at < 6 * 3600e3) {
          savedRegistration = last;
        } else if (sub || last?.u === uid) {
          await registerDevice(uid, reg, sub);
        }
      }
      await refresh();
    } catch (error) {
      console.error('Push registration check failed', error);
      await refresh().catch(() => {});
      show('通知の登録を確認できませんでした。もう一度お試しください。');
    } finally {
      button.disabled = false;
    }
    if (activeUser(uid)) nudge().catch(() => {});
  };

  // まだ通知をオンにしていない人に、タイムラインの上で「オンにする」をすすめる
  // - 通知が使える端末だけ（iPhone の Safari のままの人は「📲 アプリとして入れる」の案内が出る）
  // - 一度「許可しない」にした人には出さない（アプリの中からは直せないため）
  // - 「あとで」で 7 日間出さない
  const NUDGE_KEY = 'km-push-nudge-until';
  async function nudge() {
    const old = document.getElementById('km-push-nudge');
    if (!supported() || Notification.permission === 'denied') { old?.remove(); return; }
    const uid = window.current?.id;
    if (!activeUser(uid) || button.dataset.on === '1') { old?.remove(); return; }
    try { if (Date.now() < Number(localStorage.getItem(NUDGE_KEY) || 0)) return; } catch {}
    if (old) return;
    document.getElementById('km-notify-nudge')?.remove();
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
      if (await change(uid, true)) {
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
    .catch(error => console.error('Push status failed', error));
})();
