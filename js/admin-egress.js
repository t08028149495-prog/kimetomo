(() => {
  const admin = document.getElementById('admin');
  if (!admin) return;
  const panel = document.createElement('details');
  panel.className = 'km-fold';
  panel.id = 'km-admin-egress';
  panel.innerHTML = `
    <summary><span class="km-fold-title">Supabase 通信量・節約設定<span class="small" data-mode></span></span></summary>
    <p class="small">無料枠はキャッシュあり・なしで各5GBです。以下は通信ログから集計した直近30日間の概算です。</p>
    <div data-usage></div>
    <p class="small" data-note></p>
    <p class="small">動画は再生時に読み込み、早送りや巻き戻しには端末のメモリを使います。自動節約中はプロフィール写真の再利用時間を延ばします。常時節約中は一覧に名前の頭文字を表示し、プロフィールを開くと写真を見られます。</p>
    <div class="row" style="flex-wrap:wrap;gap:8px">
      <button type="button" class="ghost" data-refresh>更新</button>
      <button type="button" data-force disabled>節約モードを常時オンにする</button>
    </div>
    <p class="small" role="status" aria-live="polite"></p>
    <a href="https://supabase.com/dashboard/org/eqjlhhrahvbayxqifzgo/usage" target="_blank" rel="noopener">Supabaseで正式な使用量を確認する</a>`;
  admin.insertBefore(panel, document.getElementById('km-admin-links'));

  const mode = panel.querySelector('[data-mode]');
  const usage = panel.querySelector('[data-usage]');
  const note = panel.querySelector('[data-note]');
  const status = panel.querySelector('[role="status"]');
  const force = panel.querySelector('[data-force]');
  const refresh = panel.querySelector('[data-refresh]');
  let forced = false;
  let request = 0;
  const canUse = () => window.kmIsAdmin && window.current && !admin.classList.contains('hide');
  const gb = bytes => (Number(bytes) / 1e9).toFixed(2);

  function clear() {
    request++;
    force.disabled = true;
    refresh.disabled = false;
    usage.replaceChildren();
    mode.textContent = note.textContent = status.textContent = '';
  }

  function paint(data) {
    forced = data.forced === true;
    mode.textContent = forced ? '常時節約中' : data.automatic ? '自動節約中' : '通常モード';
    usage.replaceChildren();
    const hasRecent = !data.stale && Number(data.recent_days) === 3;
    for (const [label, value, average] of [
      ['キャッシュなし', data.uncached_30d, data.uncached_3d_average],
      ['キャッシュあり', data.cached_30d, data.cached_3d_average],
    ]) {
      const row = document.createElement('p');
      row.textContent = `${label}：${gb(value)} GB / 5 GB`;
      if (hasRecent && average != null) {
        const projection = Number(average) * 30;
        row.textContent += `（直近3日間のペースで30日換算 ${gb(projection)} GB）`;
        if (projection >= 5e9) row.textContent += ' 無料枠を超えるペースです。';
      }
      usage.append(row);
    }
    const days = Number(data.days_recorded);
    note.textContent = `計測できた日数 ${days}/30日（最終計測 ${data.latest_day || 'なし'}）。` +
      (data.stale ? '計測が途切れているため、節約モードで運用します。' :
       days < 30 ? '未計測の日があり、実際の使用量はこの集計より多い可能性があります。' : '');
    force.textContent = forced ? '自動切り替えに戻す' : '節約モードを常時オンにする';
    force.disabled = false;
  }

  async function load(change = false) {
    if (!canUse() || !panel.open || !window.client) return;
    const owner = window.current.id;
    const id = ++request;
    refresh.disabled = force.disabled = true;
    status.textContent = change ? '保存中…' : '読み込み中…';
    try {
      const result = change
        ? await window.client.rpc('kimetomo_admin_egress_force', {p_enabled: !forced})
        : await window.client.rpc('kimetomo_admin_egress_status');
      if (id !== request || !canUse() || window.current.id !== owner) return;
      if (result.error || !result.data) throw new Error('egress');
      paint(result.data);
      if (change) window.kmDC?.resetAvatarMode();
      status.textContent = change ? '保存しました。新しく表示する写真に順次反映します。' : '';
    } catch {
      if (id === request) status.textContent = '読み込めませんでした。更新してもう一度お試しください。';
    } finally {
      if (id === request) refresh.disabled = false;
    }
  }

  panel.addEventListener('toggle', () => { if (panel.open) void load(); });
  refresh.addEventListener('click', () => load());
  force.addEventListener('click', () => load(true));
  new MutationObserver(() => {
    if (!canUse()) clear();
    else if (panel.open && !panel.classList.contains('km-admin-off')) void load();
  }).observe(admin, { attributes: true, attributeFilter: ['class'] });
})();
