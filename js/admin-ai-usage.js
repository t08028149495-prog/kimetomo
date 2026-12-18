(() => {
  const admin = document.getElementById('admin');
  if (!admin) return;
  const panel = document.createElement('details');
  panel.id = 'km-admin-ai-usage';
  panel.className = 'km-fold';
  panel.innerHTML = `
    <summary>キメ友AIの利用状況</summary>
    <p class="small">リクエストを受け付けた回数を日本時間の日別に集計します。リピート率は期間中に2日以上利用した人の割合です。</p>
    <button type="button" class="ghost" data-reload>更新</button>
    <p class="small" role="status"></p>
    <div data-summary></div>
    <div style="overflow-x:auto"><table style="width:100%;text-align:right">
      <thead><tr><th scope="col" style="text-align:left">日付</th><th scope="col">利用人数</th><th scope="col">回数</th></tr></thead>
      <tbody></tbody></table></div>`;
  admin.append(panel);
  const status = panel.querySelector('[role="status"]');
  const summary = panel.querySelector('[data-summary]');
  const rows = panel.querySelector('tbody');
  let request = 0;

  function clear() {
    request++;
    summary.replaceChildren();
    rows.replaceChildren();
    status.textContent = '';
  }

  async function load() {
    if (!window.kmIsAdmin || admin.classList.contains('hide') || !panel.open) return;
    const client = window.client;
    const user = window.current;
    if (!client || !user) return;
    const id = ++request;
    status.textContent = '読み込み中…';
    try {
      const { data, error } = await client.rpc('kimetomo_admin_ai_usage');
      if (id !== request || !window.kmIsAdmin || window.current?.id !== user.id) return;
      if (error || !Array.isArray(data?.daily)) throw new Error('usage');
      const rate = (repeat, total) => total ? `${Math.round(repeat / total * 100)}%` : '—';
      summary.replaceChildren(...[[7,data.users7,data.repeat7],[30,data.users30,data.repeat30]].map(([days, users, repeat]) => {
        const p = document.createElement('p');
        p.textContent = `直近${days}日間：${users}人・リピート率 ${rate(repeat, users)}（${repeat}人）`;
        return p;
      }));
      rows.replaceChildren(...data.daily.map(day => {
        const row = document.createElement('tr');
        for (const [index, value] of [day.day, day.users, day.requests].entries()) {
          const cell = document.createElement(index === 0 ? 'th' : 'td');
          if (index === 0) { cell.scope = 'row'; cell.style.textAlign = 'left'; }
          cell.textContent = String(value);
          row.append(cell);
        }
        return row;
      }));
      status.textContent = `${data.since}以降の集計です。計測開始日と本日は途中までの集計です。`;
    } catch {
      if (id === request) { clear(); status.textContent = '利用状況を読み込めませんでした。'; }
    }
  }
  panel.addEventListener('toggle', () => { if (panel.open) void load(); });
  panel.querySelector('[data-reload]').addEventListener('click', load);
  new MutationObserver(() => {
    if (admin.classList.contains('hide') || !window.kmIsAdmin) clear();
    else if (panel.open) void load();
  }).observe(admin, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => {
    if (!document.body.classList.contains('km-nav-ready') || !window.kmIsAdmin) clear();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
