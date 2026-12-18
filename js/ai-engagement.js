(function () {
  const entry = document.querySelector('.km-bottom-nav [data-km-ai-entry]');
  if (!entry) return;

  const hint = document.createElement('div');
  hint.className = 'km-ai-intro-hint';
  hint.hidden = true;
  hint.innerHTML = '<button type="button" data-try-ai>暇なときも話しかけてね</button>'
    + '<button type="button" data-hide-ai-hint aria-label="AIの案内を閉じる">×</button>';
  entry.after(hint);

  const dmChat = document.getElementById('chat-section');
  const session = () => {
    if (!document.body.classList.contains('km-nav-ready')) return;
    const auth = window.kmFaqSession?.() ?? {
      client: window.client ?? window.kmDb,
      user: window.current ?? window.kmMe,
    };
    if (auth.client && auth.user?.id) return auth;
  };
  const memory = new Map();
  const pending = new Set();
  const retryAfter = new Map();
  const prefix = id => 'km-ai-entry-v1:' + id + ':';
  const introKey = id => prefix(id) + 'intro';
  const japanDay = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let account;

  function read(key) {
    try { return localStorage.getItem(key) ?? memory.get(key); }
    catch { return memory.get(key); }
  }

  function write(key, value) {
    memory.set(key, value);
    try { localStorage.setItem(key, value); } catch {}
  }

  function pendingFor(id) {
    return [...pending].some(key => key.startsWith(prefix(id)));
  }

  function hintArea() {
    return window.kmActiveTab === 'timeline' || (dmChat && dmChat.classList.contains('hidden'));
  }

  function renderHint() {
    const id = session()?.user.id;
    const typing = document.activeElement?.matches('textarea, input, [contenteditable="true"]');
    hint.hidden = !id || account?.id !== id || !account.eligible
      || !!read(introKey(id)) || !hintArea() || typing;
  }

  async function record(event) {
    const auth = session();
    if (!auth) return;
    const id = auth.user.id;
    const intro = introKey(id);
    if (event === 'dismiss' && (read(intro) === 'done' || pendingFor(id))) return;
    if (read(intro) !== 'done') write(intro, 'pending');
    if (account?.id === id) account.eligible = false;
    renderHint();

    const key = event === 'dismiss' ? intro : prefix(id) + event;
    const value = event === 'dismiss' ? 'done' : japanDay();
    const attempt = key + ':' + value;
    if (read(key) === value) {
      write(intro, 'done');
      return;
    }
    if (pending.has(attempt) || (retryAfter.get(attempt) || 0) > Date.now()) return;
    pending.add(attempt);
    let saved = false;
    try {
      const { data, error } = await auth.client.rpc('kimetomo_ai_entry_record', { p_account: id, p_event: event });
      if (!error && data === true) {
        write(key, value);
        write(intro, 'done');
        saved = true;
      }
    } catch {} finally {
      pending.delete(attempt);
      if (saved) retryAfter.delete(attempt);
      else retryAfter.set(attempt, Date.now() + 30000);
    }
  }

  async function checkIntro(auth, state) {
    state.checked = true;
    try {
      const { data, error } = await auth.client.rpc('kimetomo_ai_intro_available');
      if (account !== state || session()?.user.id !== state.id || error || typeof data !== 'boolean') return;
      state.eligible = data;
      if (!data) write(introKey(state.id), 'done');
    } catch {} finally {
      renderHint();
    }
  }

  function sync() {
    const auth = session();
    if (account?.id !== auth?.user.id) account = auth && { id: auth.user.id, checked: false, eligible: false };
    if (auth) {
      const intro = read(introKey(auth.user.id));
      if (window.kmActiveTab === 'ai') void record('tab');
      else if (intro === 'pending') void record('dismiss');
      else if (!intro && hintArea() && !account.checked) void checkIntro(auth, account);
    }
    renderHint();
  }

  hint.querySelector('[data-try-ai]').addEventListener('click', () => entry.click());
  hint.querySelector('[data-hide-ai-hint]').addEventListener('click', () => {
    void record('dismiss');
    entry.focus({ preventScroll: true });
  });
  window.kmAiEngagement = {
    recordMessage: () => void record('send'),
    dismissIntro: () => void record('dismiss'),
  };
  window.addEventListener('km-nav-ready', sync);
  window.addEventListener('storage', event => {
    if (!event.key || event.key.startsWith('km-ai-entry-v1:')) sync();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (account && !read(introKey(account.id))) account.checked = false;
    sync();
  });
  document.addEventListener('focusin', renderHint);
  document.addEventListener('focusout', () => setTimeout(renderHint, 0));
  const observer = new MutationObserver(sync);
  observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-km-tab'] });
  if (dmChat) observer.observe(dmChat, { attributes: true, attributeFilter: ['class'] });
  sync();
})();
