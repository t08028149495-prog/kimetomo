(() => {
  const admin = document.getElementById('admin');
  if (!admin) return;
  const panel = document.createElement('details');
  panel.id = 'km-admin-ai-usage';
  panel.className = 'km-fold';
  panel.innerHTML = `
    <summary>キメ友AIの利用状況</summary>
    <p class="small">日本時間の日別に集計します。タブを開いた人数と、メッセージを送信した人数をアカウント単位で数えます。初回はこれまでに記録された利用がない人です。受付回数には回答を作る前に失敗したものも含まれます。</p>
    <button type="button" class="ghost" data-reload>更新</button>
    <p class="small" role="status"></p>
    <div data-summary></div>
    <div style="overflow-x:auto"><table style="width:100%;text-align:right">
      <thead><tr><th scope="col" style="text-align:left">日付</th><th scope="col">タブ</th><th scope="col">送信</th><th scope="col">初回</th><th scope="col">タブと送信</th><th scope="col">受付人数</th><th scope="col">受付回数</th></tr></thead>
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
      summary.replaceChildren(...[7, 30].map(days => {
        const group = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = `直近${days}日間`;
        const entries = document.createElement('p');
        entries.textContent = data.entry_since
          ? `タブ ${data['tab' + days]}人、送信 ${data['send' + days]}人（初回 ${data['first' + days]}人）・2日以上送信 ${data['repeat_send' + days]}人`
          : 'タブと送信の集計は準備中です。';
        const quota = document.createElement('p');
        const users = data['users' + days], repeat = data['repeat' + days];
        quota.textContent = `AI受付 ${users}人・リピート率 ${rate(repeat, users)}（2日以上 ${repeat}人）`;
        group.append(title, entries, quota);
        return group;
      }));
      rows.replaceChildren(...data.daily.map(day => {
        const row = document.createElement('tr');
        const counts = data.entry_since && day.day >= data.entry_since
          ? [day.tab_users, day.message_users, day.first_users, day.tab_message_users]
          : ['—', '—', '—', '—'];
        for (const [index, value] of [day.day, ...counts, day.users, day.requests].entries()) {
          const cell = document.createElement(index === 0 ? 'th' : 'td');
          if (index === 0) { cell.scope = 'row'; cell.style.textAlign = 'left'; }
          cell.textContent = String(value ?? '—');
          row.append(cell);
        }
        return row;
      }));
      status.textContent = data.entry_since
        ? `受付は${data.since}、タブ・送信は${data.entry_since}以降の集計です。「タブと送信」は同じ日に両方を行った人数です。計測開始日と本日は途中までの集計です。`
        : `${data.since}以降の集計です。計測開始日と本日は途中までの集計です。`;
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
