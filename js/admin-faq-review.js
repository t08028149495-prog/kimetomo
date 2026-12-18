(() => {
  const admin = document.getElementById('admin');
  if (!admin) return;

  const panel = document.createElement('details');
  panel.id = 'km-faq-review';
  panel.className = 'km-fold';
  panel.innerHTML = `
    <summary><span class="km-fold-title">FAQ改善候補<span class="small">回答案の確認・承認</span></span></summary>
    <label>表示する候補
      <select>
        <option value="pending">未確認</option>
        <option value="held">保留</option>
        <option value="approved">反映済み</option>
        <option value="rejected">却下済み</option>
      </select>
    </label>
    <button type="button" class="ghost" data-reload>更新</button>
    <p class="small" role="status"></p>
    <div data-candidates></div>
    <button type="button" class="ghost" data-more hidden>次の候補を表示</button>
  `;
  admin.append(panel);
  setupChatSuggestions(admin);

  const filter = panel.querySelector('select');
  const status = panel.querySelector('[role="status"]');
  const list = panel.querySelector('[data-candidates]');
  const more = panel.querySelector('[data-more]');
  const pageSize = 20;
  let offset = 0;
  let request = 0;
  let view = 0;

  async function load(append = false) {
    const userId = window.current?.id;
    if (!window.kmIsAdmin || !userId || !window.client || !panel.open) return;
    const run = ++request;
    const active = () => run === request && window.kmIsAdmin && window.current?.id === userId;
    if (!append) {
      view++;
      offset = 0;
      list.replaceChildren();
    }
    const currentView = view;
    const sameView = () => view === currentView && window.kmIsAdmin && window.current?.id === userId;
    more.hidden = true;
    status.textContent = '読み込み中…';
    try {
      const { data, error } = await window.client.from('kimetomo_help_faq_reviews')
        .select('id,updated_at,previous_answer,draft,reviewed_at,reviewed_by,kimetomo_help_faq(question)')
        .eq('status', filter.value).order('created_at', { ascending: false }).order('id')
        .range(offset, offset + pageSize);
      if (!active()) return;
      if (error) throw error;
      const rows = data.slice(0, pageSize);
      const editable = ['pending', 'held'].includes(filter.value);
      list.append(...rows.map(row => render(row, editable, sameView)));
      offset += rows.length;
      more.hidden = data.length <= pageSize;
      status.textContent = offset ? '' : '該当する改善候補はありません。';
    } catch {
      if (active()) status.textContent = '改善候補を読み込めませんでした。更新してください。';
    }
  }

  function render(row, editable, active) {
    const card = document.createElement('details');
    card.className = 'km-email-box';
    card.innerHTML = `
      <summary></summary>
      <h4>候補が作られたときの回答</h4>
      <p class="km-faq-answer"></p>
      <label>回答案<textarea rows="5" maxlength="1500" class="km-faq-draft"></textarea></label>
      <p class="small" data-review-history></p>
      <div class="row" data-review-actions></div>
      <p class="small" role="status"></p>
    `;
    card.querySelector('summary').textContent = row.kimetomo_help_faq?.question ?? 'FAQ改善候補';
    card.querySelector('.km-faq-answer').textContent = row.previous_answer || '（新規FAQ）';
    const input = card.querySelector('textarea');
    input.value = row.draft;
    input.readOnly = !editable;
    if (!editable && row.reviewed_at) {
      card.querySelector('[data-review-history]').textContent =
        new Date(row.reviewed_at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }) + '　管理者ID ' + row.reviewed_by;
    }
    if (!editable) return card;

    const actions = card.querySelector('[data-review-actions]');
    const feedback = card.querySelector('[role="status"]');
    const choices = [
      ['save', '編集を保存'], ['held', '保留'], ['rejected', '却下'], ['approved', '承認してFAQに反映'],
    ];
    for (const [action, label] of choices) {
      if (action === 'held' && filter.value === 'held') continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = action === 'approved' ? '' : 'ghost';
      button.textContent = label;
      button.addEventListener('click', async () => {
        const draft = input.value.trim();
        if (!draft && action !== 'rejected') {
          feedback.textContent = '回答案を入力してください。';
          input.focus();
          return;
        }
        if (action === 'approved' && draft === row.previous_answer) {
          feedback.textContent = '回答を編集してから承認してください。';
          input.focus();
          return;
        }
        actions.querySelectorAll('button').forEach(item => { item.disabled = true; });
        input.readOnly = true;
        feedback.textContent = '処理中…';
        try {
          const { data, error } = await window.client.rpc('kimetomo_help_faq_review', {
            p_id: row.id, p_updated_at: row.updated_at, p_action: action, p_draft: draft,
          });
          if (error) throw error;
          if (!active()) return;
          const message = { save: '編集を保存しました。', held: '保留にしました。', rejected: '却下しました。', approved: 'FAQに反映しました。' }[action];
          if (action === 'save') {
            row.updated_at = data;
            feedback.textContent = message;
          } else {
            card.remove();
            offset = Math.max(0, offset - 1);
            status.textContent = message;
            window.kmLoadAdminTodo?.();
          }
        } catch (error) {
          if (active()) feedback.textContent = error.code === '40001'
            ? '別の操作で更新されました。更新ボタンを押してください。'
            : '操作結果を確認できませんでした。更新ボタンを押してください。';
        } finally {
          actions.querySelectorAll('button').forEach(item => { item.disabled = false; });
          input.readOnly = false;
        }
      });
      actions.append(button);
    }
    return card;
  }

  panel.addEventListener('toggle', () => { if (panel.open) load(); });
  filter.addEventListener('change', () => load());
  panel.querySelector('[data-reload]').addEventListener('click', () => load());
  more.addEventListener('click', () => load(true));
  new MutationObserver(() => {
    if (window.kmIsAdmin && window.current) return;
    request++;
    view++;
    list.replaceChildren();
    panel.open = false;
    status.textContent = '';
  }).observe(admin, { attributes: true, attributeFilter: ['class'] });

  function setupChatSuggestions(admin) {
    const queue = document.createElement('details');
    queue.id = 'km-faq-chat-questions';
    queue.className = 'km-fold';
    queue.innerHTML = `
      <summary><span class="km-fold-title">チャットからの質問<span class="small">質問を確認してFAQを作成</span></span></summary>
      <button type="button" class="ghost" data-refresh>更新</button>
      <p class="small" role="status"></p>
      <div data-questions></div>
    `;
    admin.append(queue);
    const list = queue.querySelector('[data-questions]');
    const status = queue.querySelector('[role="status"]');
    const pageSize = 20;
    let request = 0;

    async function load(message = '') {
      const userId = window.current?.id;
      if (!queue.open || !window.kmIsAdmin || !userId || !window.client) return;
      const run = ++request;
      const active = () => run === request && queue.open && window.kmIsAdmin && window.current?.id === userId;
      list.replaceChildren();
      status.textContent = '読み込み中…';
      try {
        const { data, error } = await window.client.from('kimetomo_help_faq_suggestions')
          .select('id,question').order('created_at').order('id').limit(pageSize + 1);
        if (!active()) return;
        if (error) throw error;
        list.append(...data.slice(0, pageSize).map(row => renderQuestion(row, active)));
        status.textContent = message || (data.length ? '' : '確認待ちの質問はありません。');
        if (data.length > pageSize) status.textContent += ' 古い順に20件を表示しています。';
      } catch {
        if (active()) status.textContent = '質問を読み込めませんでした。更新してください。';
      }
    }

    function renderQuestion(row, active) {
      const card = document.createElement('details');
      card.className = 'km-email-box';
      card.innerHTML = `
        <summary></summary>
        <form>
          <p class="small">案内や規約を確認し、個人情報を含まないQ&Aを作成してください。既存のFAQと同じ質問で公開すると、その回答を更新します。</p>
          <label>公開する質問<textarea rows="2" minlength="5" maxlength="300" required></textarea></label>
          <label>公開する回答<textarea rows="5" maxlength="1500" required></textarea></label>
          <div class="row">
            <button type="submit">FAQに反映</button>
            <button type="button" class="ghost" data-discard>質問を破棄</button>
          </div>
          <p class="small" role="status"></p>
        </form>
      `;
      card.querySelector('summary').textContent = row.question;
      const form = card.querySelector('form');
      const [question, answer] = form.querySelectorAll('textarea');
      const publish = form.querySelector('[type="submit"]');
      const discard = form.querySelector('[data-discard]');
      const status = form.querySelector('[role="status"]');

      async function resolve(action) {
        if (!active() || publish.disabled) return;
        const publishing = action === 'publish';
        const title = question.value.trim();
        const reply = answer.value.trim();
        if (publishing && (title.length < 5 || !reply)) {
          status.textContent = '公開する質問と回答を入力してください。';
          return;
        }
        publish.disabled = discard.disabled = question.readOnly = answer.readOnly = true;
        status.textContent = '処理中…';
        try {
          const { error } = await window.client.rpc('kimetomo_help_faq_resolve_suggestion', {
            p_id: row.id, p_action: action, p_question: publishing ? title : null, p_answer: publishing ? reply : null,
          });
          if (error) throw error;
          if (!active()) return;
          card.remove();
          window.kmLoadAdminTodo?.();
          const remaining = list.childElementCount;
          queue.querySelector('[role="status"]').textContent = publishing
            ? 'FAQを公開しました。'
            : '質問を破棄しました。';
          if (!remaining) void load(queue.querySelector('[role="status"]').textContent);
        } catch (error) {
          if (active()) status.textContent = error?.code === '40001'
            ? '別の操作で処理されました。更新してください。'
            : '処理できませんでした。もう一度お試しください。';
        } finally {
          publish.disabled = discard.disabled = question.readOnly = answer.readOnly = false;
        }
      }

      form.addEventListener('submit', event => {
        event.preventDefault();
        void resolve('publish');
      });
      discard.addEventListener('click', () => resolve('discard'));
      return card;
    }

    queue.addEventListener('toggle', () => { if (queue.open) void load(); });
    queue.querySelector('[data-refresh]').addEventListener('click', () => load());
    new MutationObserver(() => {
      if (window.kmIsAdmin && window.current) return;
      request++;
      list.replaceChildren();
      queue.open = false;
      status.textContent = '';
    }).observe(admin, { attributes: true, attributeFilter: ['class'] });
  }
})();
