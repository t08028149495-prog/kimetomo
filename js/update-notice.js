
/* 更新のお知らせ、タイムラインのボタン、下向きスワイプで共通の更新確認。 */
(function () {
  const version = document.querySelector('meta[name="km-app-version"]')?.content;
  const bar = document.getElementById('km-update');
  if (!version || !bar || !/^https?:/.test(location.protocol)) return;

  const refreshParam = 'km-refresh';
  const failureMessage = '最新版を確認できませんでした。もう一度お試しください。';
  const currentUrl = new URL(location.href);
  if (currentUrl.searchParams.has(refreshParam)) {
    currentUrl.searchParams.delete(refreshParam);
    history.replaceState(history.state, '', currentUrl);
  }

  let pendingCheck = null;
  let refreshing = false;
  let hiddenAt = 0;

  async function readVersion() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(location.pathname + '?km-check=' + Date.now(), {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(failureMessage);
      const html = await response.text();
      const latest = html.match(/<meta name="km-app-version" content="([a-f0-9]{16})">/)?.[1];
      if (!latest) throw new Error(failureMessage);
      return latest;
    } finally {
      clearTimeout(timeout);
    }
  }

  function checkForUpdate() {
    if (!pendingCheck) {
      pendingCheck = readVersion().then(latest => {
        const available = latest !== version;
        bar.classList.toggle('hide', !available);
        if (available) bar.querySelector('span').textContent = '✨ キメ友SNSが新しくなりました';
        return available;
      }).finally(() => { pendingCheck = null; });
    }
    return pendingCheck;
  }

  function hasDraft() {
    const fields = document.querySelectorAll('[data-km-dirty], textarea, input:not([readonly])');
    return [...fields].some(field => {
      if (field.dataset.kmDirty || field.files?.length) return true;
      if (field.matches('#km-username, #km-email-input, #km-profile-edit *, [type=checkbox], [type=radio], [type=hidden]')) return false;
      const composer = field.matches('#timeline-body, #chat-text, #km-personal-message, #km-help-question');
      return (composer || field.getClientRects().length > 0) &&
        !!field.value?.trim() && field.value !== field.defaultValue;
    });
  }

  window.kmRefreshPage = async function (refreshData) {
    if (refreshing) return 'cancelled';
    refreshing = true;
    let navigating = false;
    try {
      const available = await checkForUpdate().catch(() => null);
      if (available || (available === false && !window.kmRefreshData)) {
        if (hasDraft() && !confirm('入力中の内容が消えますが、更新しますか？')) return 'cancelled';
        // 読み込み先のURLを毎回変え、ブラウザや配信サーバーが持つ古い画面を避ける。
        const url = new URL(location.href);
        url.searchParams.set(refreshParam, String(Date.now()));
        location.replace(url.href);
        navigating = true;
        return 'reloading';
      }
      if (refreshData && await refreshData() === false) return 'cancelled';
      return available === null ? 'version-check-failed' : 'updated';
    } finally {
      if (!navigating) refreshing = false;
    }
  };

  const button = document.getElementById('km-update-btn');
  button.onclick = async () => {
    button.disabled = true;
    button.textContent = '確認中…';
    try {
      const result = await window.kmRefreshPage();
      if (result === 'reloading') return;
      if (result === 'version-check-failed') bar.querySelector('span').textContent = failureMessage;
    } catch {
      bar.querySelector('span').textContent = failureMessage;
    }
    button.disabled = false;
    button.textContent = '更新する';
  };

  const check = () => checkForUpdate().catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (Date.now() - hiddenAt > 60000) check();
  });
  setInterval(() => { if (!document.hidden) check(); }, 30 * 60000);
  setTimeout(check, 4000);
})();
