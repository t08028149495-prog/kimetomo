(function () {
  const home = document.getElementById('km-ai-faq-home');
  const dialog = document.createElement('dialog');
  dialog.className = 'km-ai-faq-dialog';
  dialog.setAttribute('aria-labelledby', 'km-ai-faq-title');
  const template = document.createElement('template');
  template.innerHTML = `
<section id="km-ai-faq" class="panel km-ai-faq-panel" aria-labelledby="km-ai-faq-title">
  <div class="km-ai-faq-actions">
    <h2 id="km-ai-faq-title">キメ友AI</h2>
    <div class="km-ai-faq-controls"><button id="km-ai-faq-reset" type="button" class="ghost" hidden>会話をリセット</button><button id="km-ai-faq-close" type="button" class="ghost" autofocus hidden>閉じる</button></div>
  </div>
  <div id="km-ai-faq-suggestions" class="km-ai-faq-suggestions" role="group" aria-label="よくある質問">
    <button class="ghost" type="button">通知をオンにするには？</button>
    <button class="ghost" type="button">通知が届かない</button>
    <button class="ghost" type="button">画像付きで投稿するには？</button>
    <button class="ghost" type="button">友だちを招待するには？</button>
    <button class="ghost" type="button">知らない人からのDMを止めるには？</button>
  </div>
  <div id="km-ai-faq-log" role="log" aria-label="AIとのやりとり"></div>
  <form id="km-ai-faq-form">
    <label for="km-ai-faq-question">キメ友の使い方について質問する</label>
    <input id="km-ai-faq-question" type="text" maxlength="300" required autocomplete="off" placeholder="例：通知をオンにするには？">
    <button id="km-ai-faq-send" class="full" type="submit">質問する</button>
  </form>
  <p id="km-ai-faq-status" class="small" role="status"></p>
  <p class="small">質問はAIサービスに送られます。パスワードや個人情報は入力しないでください。</p>
  <p class="small"><a href="./guide.html">使い方ガイド</a> · <a href="./terms.html#contact">運営に問い合わせる</a></p>
</section>
  `;
  const panel = template.content.firstElementChild;
  (home || dialog).append(panel);
  document.body.append(dialog);
  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'km-ai-faq-launch';
  launcher.textContent = '🤖 AIに聞く';
  launcher.setAttribute('aria-haspopup', 'dialog');
  launcher.hidden = true;
  document.body.append(launcher);
  const form = document.getElementById('km-ai-faq-form');
  const input = document.getElementById('km-ai-faq-question');
  const send = document.getElementById('km-ai-faq-send');
  const log = document.getElementById('km-ai-faq-log');
  const status = document.getElementById('km-ai-faq-status');
  const reset = document.getElementById('km-ai-faq-reset');
  const suggestions = document.getElementById('km-ai-faq-suggestions');
  const close = document.getElementById('km-ai-faq-close');
  const session = () => window.kmFaqSession?.() ?? {
    client: window.client ?? window.kmDb,
    user: window.current ?? window.kmMe,
  };
  const available = () => document.body.matches('.km-nav-ready, .km-faq-auth-ready') && !!session().user;
  let sessionUser = null;
  const guideSections = new Set(['install', 'timeline', 'group', 'dm', 'safety', 'profile', 'invite', 'start', 'help']);
  const actions = {
    notifications: { label: '通知の設定を開く', href: './?tab=profile#push-settings', tab: 'profile', target: 'push-settings' },
    timeline: { label: 'タイムラインを開く', href: './', tab: 'timeline' },
    group: { label: 'グループを開く', href: './?tab=chat', tab: 'chat' },
    dm: { label: 'DMを開く', href: './dm.html' },
    safety: { label: '安心の設定を開く', href: './?tab=profile#km-safety-box', tab: 'profile', target: 'km-safety-box' },
    profile: { label: 'プロフィールを開く', href: './?tab=profile', tab: 'profile' },
    invite: { label: '招待の画面へ移動', href: './?tab=profile#km-share-top', tab: 'profile', target: 'km-share-top' },
    blocked: { label: 'ブロック一覧を開く', href: './blocked.html' },
    bug_report: { label: '不具合報告欄を開く', href: './?tab=profile#km-bug-fold', tab: 'profile', target: 'km-bug-fold' },
    contact: { label: '運営に問い合わせる', href: './terms.html#contact' },
  };
  const followUp = {
    unclear: 'どの機能について知りたいですか？「画像付きで投稿するには？」のように、機能名を入れて聞いてください。',
    multiple: '質問を1つずつ送ってください。たとえば、まず「通知をオンにするには？」と聞いてみてください。',
    unrelated: 'このチャットでは、キメ友の使い方をご案内しています。投稿やDM、通知などについて質問できます。',
  };
  let request = 0;
  let previousTopics = [];
  let previousDevice = null;

  function syncLauncher() {
    const enabled = available();
    const nextUser = enabled ? session().user.id : null;
    if (sessionUser !== nextUser) {
      clearConversation();
      sessionUser = nextUser;
      if (dialog.open) dialog.close();
    }
    launcher.hidden = !enabled || document.body.dataset.kmTab === 'ai';
  }
  new MutationObserver(syncLauncher).observe(document.body, {
    attributes: true, attributeFilter: ['class', 'data-km-tab'],
  });
  window.addEventListener('km-nav-ready', syncLauncher);
  syncLauncher();

  launcher.addEventListener('click', () => {
    if (!available() || dialog.open) return;
    close.hidden = false;
    dialog.append(panel);
    dialog.showModal();
    log.scrollTop = log.scrollHeight;
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    close.hidden = true;
    if (home) home.append(panel);
    if (!launcher.hidden && (document.activeElement === document.body || dialog.contains(document.activeElement))) {
      launcher.focus({ preventScroll: true });
    }
  });

  function addLine(entry, message, link, actionId, options) {
    const line = document.createElement('p');
    line.textContent = message;
    if (link) {
      const a = document.createElement('a');
      a.href = link.href;
      a.textContent = link.label;
      line.append(document.createElement('br'), a);
    }
    entry.append(line);
    if (Object.hasOwn(actions, actionId)) {
      const action = actions[actionId];
      const route = document.createElement('a');
      route.className = 'km-ai-faq-action';
      route.href = action.href;
      route.textContent = action.label;
      route.addEventListener('click', (event) => {
        if (!action.tab || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const tab = document.querySelector('.km-bottom-nav [data-km-go="' + action.tab + '"]');
        if (!tab || !document.body.classList.contains('km-nav-ready')) return;
        event.preventDefault();
        if (dialog.open) dialog.close();
        tab.click();
        if (!action.target) return;
        const target = document.getElementById(action.target);
        if (target?.tagName === 'DETAILS') target.open = true;
        requestAnimationFrame(() => target?.scrollIntoView({ block: 'start', behavior: 'instant' }));
      });
      entry.append(route);
    }
    if (Array.isArray(options)) addReplyOptions(entry, options);
  }

  function addReplyOptions(entry, options) {
    const group = document.createElement('div');
    group.className = 'km-ai-faq-suggestions';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '次の確認');
    for (const option of options) {
      if (!isGuideAnswer(option) || typeof option.label !== 'string') continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ghost';
      button.textContent = option.label;
      button.addEventListener('click', () => {
        if (send.disabled || !available() || entry !== log.lastElementChild) return;
        addQuestion(option.label);
        if (typeof option.topic === 'string') previousTopics = [option.topic];
        if (typeof option.device === 'string') previousDevice = option.device;
        addMessage('キメ友AI', option.answer, guideLink(option.guide), option.action, option.options);
        input.focus({ preventScroll: true });
      });
      group.append(button);
    }
    if (group.childElementCount) entry.append(group);
  }

  function isGuideAnswer(value) {
    return typeof value?.answer === 'string' && guideSections.has(value.guide);
  }

  function addMessage(speaker, message, link, action, options, extra) {
    const entry = document.createElement('div');
    entry.className = 'km-ai-faq-message';
    entry.toggleAttribute('data-self', speaker === 'あなた');
    const label = document.createElement('strong');
    label.textContent = speaker;
    entry.append(label);
    addLine(entry, message, link, action, options);
    if (extra) addLine(entry, extra.answer, guideLink(extra.guide), extra.action, extra.options);
    log.append(entry);
    log.scrollTop = log.scrollHeight;
  }

  function guideLink(guide) {
    return { href: './guide.html#' + guide, label: '使い方ガイドで詳しく見る' };
  }

  function addQuestion(question) {
    log.lastElementChild?.querySelectorAll('button').forEach(button => { button.disabled = true; });
    while (log.childElementCount >= 16) {
      log.firstElementChild.remove();
      log.firstElementChild.remove();
    }
    addMessage('あなた', question);
    reset.hidden = false;
    suggestions.hidden = true;
  }

  function clearConversation() {
    request++;
    previousTopics = [];
    previousDevice = null;
    input.value = '';
    send.disabled = false;
    status.textContent = '';
    log.replaceChildren();
    reset.hidden = true;
    suggestions.hidden = false;
  }
  reset.addEventListener('click', () => {
    clearConversation();
    input.focus();
  });
  suggestions.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || send.disabled) return;
    input.value = button.textContent.trim();
    input.focus({ preventScroll: true });
    form.requestSubmit(send);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { client, user } = session();
    const userId = user?.id;
    const question = input.value.trim();
    if (!available() || !userId || !client || send.disabled) return;
    if (!question) {
      status.textContent = '質問を入力してください。';
      input.focus();
      return;
    }
    const turn = ++request;
    const isCurrent = () => turn === request && available() && session().user?.id === userId;
    addQuestion(question);
    input.value = '';
    send.disabled = true;
    status.textContent = '回答を探しています…';

    try {
      const { data, error } = await client.functions.invoke('kimetomo-typesafe', {
        body: {
          mode: 'faq', message: question, previous_topic: previousTopics.at(-1),
          previous_topics: previousTopics, previous_device: previousDevice,
        },
      });
      if (!isCurrent()) return;
      if (error) throw error;
      if (data?.status === 'answered' && isGuideAnswer(data)) {
        const extra = isGuideAnswer(data.extra) ? data.extra : null;
        previousTopics = Array.isArray(data.topics) ? data.topics.filter(topic => typeof topic === 'string').slice(0, 2)
          : typeof data.topic === 'string' ? [data.topic] : [];
        previousDevice = typeof (extra?.device ?? data.device) === 'string' ? extra?.device ?? data.device : null;
        addMessage('キメ友AI', data.answer, guideLink(data.guide), data.action, data.options, extra);
      } else if (Object.hasOwn(followUp, data?.status)) {
        if (data.status === 'unrelated') {
          previousTopics = [];
          previousDevice = null;
        }
        addMessage('キメ友AI', followUp[data.status]);
      } else if (data?.status === 'unmatched') {
        previousTopics = [];
        previousDevice = null;
        addMessage('キメ友AI', 'この質問に合う案内が見つかりませんでした。個別の相談は運営にお問い合わせください。', {
          href: './terms.html#contact', label: '運営に問い合わせる',
        });
      } else if (data?.status === 'rate_limited') {
        if (!input.value) input.value = question;
        addMessage('キメ友AI', '質問が混み合っています。少し時間をおいて、もう一度お試しください。');
      } else {
        throw new Error('FAQ unavailable');
      }
    } catch {
      if (isCurrent()) {
        if (!input.value) input.value = question;
        addMessage('キメ友AI', 'いまは回答できません。時間をおいて試すか、使い方ガイドをご覧ください。', {
          href: './guide.html', label: '使い方ガイドを開く',
        });
      }
    } finally {
      if (isCurrent()) {
        send.disabled = false;
        status.textContent = '';
      }
    }
  });
})();
