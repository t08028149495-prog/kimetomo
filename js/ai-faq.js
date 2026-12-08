(function () {
  const home = document.getElementById('km-ai-faq-home');
  const dialog = document.createElement('dialog');
  dialog.className = 'km-ai-faq-dialog';
  dialog.setAttribute('aria-labelledby', 'km-ai-faq-title');
  const template = document.createElement('template');
  template.innerHTML = `
<section id="km-ai-faq" class="panel km-ai-faq-panel" aria-labelledby="km-ai-faq-title">
  <div class="km-ai-faq-actions">
    <h2 id="km-ai-faq-title" class="km-ai-faq-identity"><img class="km-ai-avatar" src="./kimetomo-ai-avatar.png" width="36" height="36" alt="">キメ友AI</h2>
    <div class="km-ai-faq-controls"><button id="km-ai-faq-reset" type="button" class="ghost" hidden>会話をリセット</button><button id="km-ai-faq-close" type="button" class="ghost" autofocus hidden>閉じる</button></div>
  </div>
  <div class="km-ai-faq-modes" role="group" aria-label="キメ友AIでできること">
    <button type="button" class="ghost" data-km-faq-mode="faq" aria-pressed="true">使い方を聞く</button>
    <button type="button" class="ghost" data-km-faq-mode="smalltalk" aria-pressed="false">雑談する</button>
  </div>
  <details id="km-ai-faq-prompt-list" open>
    <summary id="km-ai-faq-prompt-title">よくある質問</summary>
    <div id="km-ai-faq-suggestions" class="km-ai-faq-suggestions"></div>
  </details>
  <div id="km-ai-faq-log" role="log" aria-label="AIとのやりとり"></div>
  <form id="km-ai-faq-form">
    <label id="km-ai-faq-label" for="km-ai-faq-question">キメ友の使い方について質問する</label>
    <textarea id="km-ai-faq-question" rows="2" maxlength="300" required autocomplete="off" placeholder="例：通知をオンにするには？"></textarea>
    <button id="km-ai-faq-send" class="full" type="submit">質問する</button>
  </form>
  <p id="km-ai-faq-status" class="small" role="status"></p>
  <p id="km-ai-faq-privacy" class="small">質問はAIサービスに送られます。パスワードや個人情報は入力しないでください。</p>
  <p class="small"><a href="./guide.html">使い方ガイド</a> · <a href="./terms.html#contact">運営に問い合わせる</a></p>
</section>
  `;
  const panel = template.content.firstElementChild;
  (home || dialog).append(panel);
  document.body.append(dialog);
  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'km-ai-faq-launch';
  launcher.append(aiAvatar(26), 'AIに聞く');
  launcher.setAttribute('aria-haspopup', 'dialog');
  launcher.hidden = true;
  document.body.append(launcher);
  const form = document.getElementById('km-ai-faq-form');
  const input = document.getElementById('km-ai-faq-question');
  const send = document.getElementById('km-ai-faq-send');
  const log = document.getElementById('km-ai-faq-log');
  const status = document.getElementById('km-ai-faq-status');
  const reset = document.getElementById('km-ai-faq-reset');
  const promptList = document.getElementById('km-ai-faq-prompt-list');
  const promptTitle = document.getElementById('km-ai-faq-prompt-title');
  const suggestions = document.getElementById('km-ai-faq-suggestions');
  const close = document.getElementById('km-ai-faq-close');
  const intro = document.getElementById('km-ai-faq-intro');
  const modeButtons = [...panel.querySelectorAll('[data-km-faq-mode]')];
  const inputLabel = document.getElementById('km-ai-faq-label');
  const privacy = document.getElementById('km-ai-faq-privacy');
  const session = () => window.kmFaqSession?.() ?? {
    client: window.client ?? window.kmDb,
    user: window.current ?? window.kmMe,
  };
  const available = () => document.body.matches('.km-nav-ready, .km-faq-auth-ready') && !!session().user;
  let sessionUser = null;
  let seenIntroFor = null;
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
    unclear: 'どの操作について知りたいですか？ 下の候補を選ぶか、機能名を入れて聞いてください。',
    clarify: '知りたい内容に近い案内を選んでください。どれも違うときは、機能名や困っていることをもう少し詳しく教えてください。',
    multiple: '質問を1つずつ送ってください。たとえば、まず「通知をオンにするには？」と聞いてみてください。',
    unrelated: 'このチャットでは、キメ友の使い方をご案内しています。投稿やDM、通知などについて質問できます。',
  };
  const contactLink = { href: './terms.html#contact', label: '運営に問い合わせる' };
  const noMatch = 'この質問に合う案内が見つかりませんでした。個別の相談は運営にお問い合わせください。';
  const prompts = {
    home: [
      ['notifications', '通知をオンにするには？'],
      ['notification_problem', '通知が届かない'],
      ['timeline', '画像付きで投稿するには？'],
      ['invite', '友だちを招待するには？'],
    ],
    timeline: [
      ['timeline', '画像付きで投稿するには？'],
      ['edit_post', '自分の投稿を編集するには？'],
      ['mute', '特定の人の投稿を非表示にするには？'],
    ],
    chat: [
      ['group_chat', 'グループにメッセージを送るには？'],
      ['group_reply', 'グループで発言に返信するには？'],
      ['report', 'グループの発言を通報するには？'],
    ],
    dm: [
      ['direct_message', 'DMを送るには？'],
      ['dm_pin', 'よく話す相手を上に固定するには？'],
      ['dm_settings', '知らない人からのDMを止めるには？'],
    ],
    profile: [
      ['profile', '表示名やアイコンを変えるには？'],
      ['notifications', '通知をオンにするには？'],
      ['notification_problem', '通知が届かない'],
      ['invite', '友だちを招待するには？'],
    ],
    blocked: [
      ['block', 'ブロックを解除するには？'],
      ['mute', 'ミュートすると何が変わる？'],
      ['report', '通報するには？'],
    ],
  };
  const promptTitles = {
    timeline: 'タイムラインでよくある質問',
    chat: 'グループでよくある質問',
    dm: 'DMでよくある質問',
    profile: 'プロフィールでよくある質問',
    blocked: 'ブロック・通報について',
  };
  let promptScreen = null;
  let request = 0;
  let previousTopics = [];
  let previousDevice = null;
  let mode = 'faq';
  let talkHistory = [];
  const modeViews = {
    faq: { draft: '', messages: document.createDocumentFragment() },
    smalltalk: { draft: '', messages: document.createDocumentFragment() },
  };
  const talkPrompts = ['今日はちょっと疲れた', '最近の楽しみについて話したい', '気分転換に雑談したい'];

  function setBusy(busy) {
    send.disabled = busy;
    for (const button of modeButtons) button.disabled = busy;
  }

  function showMode() {
    const talking = mode === 'smalltalk';
    inputLabel.textContent = talking ? '気軽に話しかけてください' : 'キメ友の使い方について質問する';
    send.textContent = talking ? '送信する' : '質問する';
    privacy.textContent = talking
      ? '入力した内容と、この雑談の直近のやりとりをClaudeに送ります。パスワードや個人情報は入力しないでください。'
      : '質問はAIサービスに送られます。パスワードや個人情報は入力しないでください。';
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.kmFaqMode === mode));
    reset.hidden = !log.childElementCount;
    refreshPrompts();
    log.scrollTop = log.scrollHeight;
  }

  function switchMode(next) {
    if (next === mode || send.disabled) return;
    modeViews[mode].draft = input.value;
    modeViews[mode].messages.append(...log.childNodes);
    mode = next;
    log.append(modeViews[mode].messages);
    input.value = modeViews[mode].draft;
    status.textContent = '';
    promptScreen = null;
    showMode();
  }
  for (const button of modeButtons) {
    button.addEventListener('click', () => switchMode(button.dataset.kmFaqMode));
  }

  function aiAvatar(size) {
    const avatar = document.createElement('img');
    avatar.className = 'km-ai-avatar';
    avatar.src = './kimetomo-ai-avatar.png';
    avatar.alt = '';
    avatar.width = size;
    avatar.height = size;
    return avatar;
  }

  function currentScreen() {
    if (location.pathname.endsWith('/dm.html')) return 'dm';
    if (location.pathname.endsWith('/blocked.html')) return 'blocked';
    const tab = document.body.dataset.kmTab;
    return Object.hasOwn(prompts, tab) ? tab : 'home';
  }

  function addPromptButtons(group, screen, active = () => true) {
    for (const [topic, question] of prompts[screen]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ghost';
      button.textContent = question;
      button.addEventListener('click', () => {
        if (send.disabled || !available() || !active()) return;
        const composerFocused = document.activeElement === button;
        sendQuestion(question, screen, topic);
        if (composerFocused) input.focus({ preventScroll: true });
      });
      group.append(button);
    }
  }

  function refreshPrompts() {
    const screen = mode === 'smalltalk' ? 'smalltalk' : currentScreen();
    if (screen === promptScreen) return;
    promptScreen = screen;
    suggestions.replaceChildren();
    if (mode === 'smalltalk') {
      promptTitle.textContent = '話しかけるきっかけ';
      input.placeholder = '例：今日はちょっと疲れた';
      for (const prompt of talkPrompts) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ghost';
        button.textContent = prompt;
        button.addEventListener('click', () => sendQuestion(prompt, currentScreen()));
        suggestions.append(button);
      }
    } else {
      promptTitle.textContent = promptTitles[screen] ?? 'よくある質問';
      addPromptButtons(suggestions, screen);
      input.placeholder = '例：' + prompts[screen][0][1];
    }
    promptList.open = !log.childElementCount;
  }

  function syncLauncher() {
    const enabled = available();
    const nextUser = enabled ? session().user.id : null;
    if (sessionUser !== nextUser) {
      clearConversation(true);
      sessionUser = nextUser;
      if (dialog.open) dialog.close();
    }
    launcher.hidden = !enabled || document.body.dataset.kmTab === 'ai';
    if (intro) intro.hidden = !enabled || hasSeenIntro(nextUser);
    refreshPrompts();
  }

  function hasSeenIntro(userId) {
    if (seenIntroFor === userId) return true;
    try { return localStorage.getItem('km-ai-faq-intro:' + userId) === '1'; }
    catch { return false; }
  }

  function finishIntro() {
    if (!sessionUser || seenIntroFor === sessionUser) return;
    seenIntroFor = sessionUser;
    try { localStorage.setItem('km-ai-faq-intro:' + sessionUser, '1'); }
    catch { /* 保存できない場合も、このページでは閉じたままにする。 */ }
    if (intro) intro.hidden = true;
  }
  new MutationObserver(syncLauncher).observe(document.body, {
    attributes: true, attributeFilter: ['class', 'data-km-tab'],
  });
  window.addEventListener('km-nav-ready', syncLauncher);
  syncLauncher();

  function openChat() {
    if (!available() || dialog.open) return false;
    close.hidden = false;
    refreshPrompts();
    dialog.append(panel);
    dialog.showModal();
    log.scrollTop = log.scrollHeight;
    return true;
  }
  launcher.addEventListener('click', openChat);
  intro?.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || !available()) return;
    if (button.hasAttribute('data-km-faq-dismiss')) {
      finishIntro();
      launcher.focus({ preventScroll: true });
      return;
    }
    const topic = button.dataset.kmFaqQuestion;
    if (topic && !send.disabled) {
      switchMode('faq');
      if (openChat()) sendQuestion(button.textContent.trim(), 'timeline', topic);
    }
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
      route.textContent = actionId === 'dm' && currentScreen() === 'dm' ? 'DM画面に戻る' : action.label;
      route.addEventListener('click', (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (dialog.open && !action.target && (action.tab ?? actionId) === currentScreen()) {
          event.preventDefault();
          dialog.close();
          return;
        }
        if (!action.tab) return;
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
        if (send.disabled || !available()) return;
        if (!entry.classList.contains('km-ai-faq-part') && entry !== log.lastElementChild) return;
        group.querySelectorAll('button').forEach(choice => { choice.disabled = true; });
        addQuestion(option.label);
        if (typeof option.topic === 'string') previousTopics = [option.topic];
        if (typeof option.device === 'string') previousDevice = option.device;
        const reply = addMessage('キメ友AI', option.answer, guideLink(option.guide), option.action, option.options);
        addResolution(reply, option);
        input.focus({ preventScroll: true });
      });
      group.append(button);
    }
    if (group.childElementCount) entry.append(group);
  }

  const bellChecks = [
    { label: 'ベルには出ている', guide: 'help', action: 'bug_report',
      answer: 'キメ友にはお知らせが届いています。次に、端末やブラウザでキメ友の通知が許可されているか確認してください。そこも許可済みなら、端末・ブラウザ・通知の種類・発生時刻を添えて運営に報告してください。' },
    { label: 'ベルにも出ていない', guide: 'help', action: 'bug_report',
      answer: '通知の元になったDMや返信がキメ友内に届いているか確認してください。届いているのにベルにも出ない場合は、通知の種類と発生時刻を添えて運営に報告してください。' },
  ];

  function askAboutBell() {
    addMessage('キメ友AI', 'キメ友のベルには、届かなかった通知のお知らせが表示されていますか？',
      null, null, bellChecks);
  }

  function addResolution(entry, answer) {
    if (!answer.action || ['contact', 'bug_report'].includes(answer.action)) return;
    let voteId;
    const notice = document.createElement('p');
    notice.setAttribute('role', 'status');
    const group = document.createElement('div');
    group.className = 'km-ai-faq-suggestions';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'この案内で解決しましたか？');
    for (const label of ['解決した', 'まだ困っている']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ghost';
      button.textContent = label;
      button.addEventListener('click', async () => {
        if (send.disabled || !available() || entry.closest('.km-ai-faq-message') !== log.lastElementChild) return;
        const { client, user } = session();
        if (!client || !user) return;
        const choices = [...group.querySelectorAll('button')];
        choices.forEach(choice => { choice.disabled = true; });
        notice.textContent = '集計に送信しています…';
        group.append(notice);
        const resolved = label === '解決した';
        let recorded = false;
        try {
          voteId ??= crypto.randomUUID();
          const { error } = await client.rpc('kimetomo_submit_ai_feedback', {
            p_vote: voteId, p_category: answer.action, p_resolved: resolved,
          });
          recorded = !error;
        } catch {
          // Continue troubleshooting if feedback cannot be saved.
        }
        if (session().user?.id !== user.id) return;
        if (!recorded && resolved) {
          notice.textContent = '送信できませんでした。もう一度お試しください。';
          choices.forEach(choice => { choice.disabled = false; });
          return;
        }
        group.replaceChildren(notice);
        notice.textContent = resolved ? '解決したと回答しました。'
          : recorded ? '次の案内を表示しました。' : '集計への送信に失敗しました。次の案内を表示しました。';
        if (mode !== 'faq' || entry.closest('.km-ai-faq-message') !== log.lastElementChild) return;
        if (resolved) {
          if (entry === log.lastElementChild) {
            previousTopics = [];
            previousDevice = null;
          }
        } else {
          addQuestion(label);
          if (answer.action === 'notifications' && ['notifications', 'notification_problem'].includes(answer.topic)) askAboutBell();
          else addMessage('キメ友AI', 'どの手順で止まったか教えてください。操作しても画面が変わらない場合や、エラーが出る場合は運営に報告できます。',
            null, 'bug_report');
        }
        input.focus({ preventScroll: true });
      });
      group.append(button);
    }
    entry.append(group);
  }

  function isGuideAnswer(value) {
    return typeof value?.answer === 'string' && guideSections.has(value.guide);
  }

  function messageEntry(speaker) {
    const entry = document.createElement('div');
    entry.className = 'km-ai-faq-message';
    entry.toggleAttribute('data-self', speaker === 'あなた');
    const label = document.createElement('strong');
    if (speaker === 'キメ友AI') {
      label.className = 'km-ai-faq-identity';
      label.append(aiAvatar(22));
    }
    label.append(speaker);
    entry.append(label);
    return entry;
  }

  function appendMessage(entry) {
    log.append(entry);
    log.scrollTop = log.scrollHeight;
  }

  function addMessage(speaker, message, link, action, options, extra) {
    const entry = messageEntry(speaker);
    addLine(entry, message, link, action, options);
    if (extra) addLine(entry, extra.answer, guideLink(extra.guide), extra.action, extra.options);
    appendMessage(entry);
    return entry;
  }

  function guideLink(guide) {
    return { href: './guide.html#' + guide, label: '使い方ガイドで詳しく見る' };
  }

  function rememberAnswers(answers) {
    if (!answers.length) return;
    const topics = answers.flatMap(reply => Array.isArray(reply.topics) ? reply.topics : [reply.topic]);
    previousTopics = [...new Set(topics.filter(topic => typeof topic === 'string'))].slice(-3);
    previousDevice = answers.map(reply => reply.extra?.device ?? reply.device)
      .findLast(device => typeof device === 'string') ?? null;
  }

  function renderParts(parts) {
    const entry = messageEntry('キメ友AI');
    const answered = [];
    parts.slice(0, 3).forEach((part, index) => {
      const section = document.createElement('section');
      section.className = 'km-ai-faq-part';
      const heading = document.createElement('h3');
      heading.textContent = `${index + 1}つ目の質問`;
      section.append(heading);
      entry.append(section);
      if (part?.status === 'answered' && isGuideAnswer(part)) {
        answered.push(part);
        addLine(section, part.answer, guideLink(part.guide), part.action);
        if (isGuideAnswer(part.extra)) {
          addLine(section, part.extra.answer, guideLink(part.extra.guide), part.extra.action);
        }
        // 選択肢は、この回答のカードを基準に操作できるようにする。
        if (Array.isArray(part.options)) addReplyOptions(section, part.options);
        if (isGuideAnswer(part.extra) && Array.isArray(part.extra.options)) addReplyOptions(section, part.extra.options);
        addResolution(section, part);
      } else if (part?.status === 'clarify') {
        addLine(section, followUp.clarify, null, null, part.options);
      } else if (part?.status === 'unrelated') {
        addLine(section, followUp.unrelated);
      } else if (part?.status === 'unclear' || part?.status === 'multiple') {
        addLine(section, '知りたい機能や操作を、質問欄で具体的に聞き直してください。');
      } else {
        addLine(section, noMatch, contactLink);
      }
    });
    if (answered.length) finishIntro();
    rememberAnswers(answered);
    appendMessage(entry);
  }

  function addQuestion(question) {
    log.lastElementChild?.querySelectorAll('.km-ai-faq-suggestions button')
      .forEach(button => { button.disabled = true; });
    while (log.childElementCount >= 16) {
      log.firstElementChild.remove();
      log.firstElementChild.remove();
    }
    addMessage('あなた', question);
    reset.hidden = false;
    promptList.open = false;
  }

  function clearConversation(all = false) {
    request++;
    if (all || mode === 'faq') {
      previousTopics = [];
      previousDevice = null;
    }
    if (all || mode === 'smalltalk') talkHistory = [];
    if (all) {
      for (const view of Object.values(modeViews)) {
        view.draft = '';
        view.messages.replaceChildren();
      }
      mode = 'faq';
    }
    input.value = '';
    setBusy(false);
    status.textContent = '';
    log.replaceChildren();
    reset.hidden = true;
    promptScreen = null;
    showMode();
  }
  reset.addEventListener('click', () => {
    clearConversation();
    input.focus();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    sendQuestion(input.value.trim(), currentScreen());
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!send.disabled) form.requestSubmit(send);
  });

  async function sendQuestion(question, screen, quickTopic) {
    const { client, user } = session();
    const userId = user?.id;
    if (!available() || !userId || !client || send.disabled) return;
    if (!question) {
      status.textContent = mode === 'smalltalk' ? 'メッセージを入力してください。' : '質問を入力してください。';
      input.focus();
      return;
    }
    if (!quickTopic) {
      // Split explicit topic changes while keeping the two modes' histories separate.
      const mixed = question.match(/^(.+?)[。！!？?、\s]*(?:そういえば|ちなみに)[、,\s]*(.+)$/su);
      const help = mixed?.[2];
      if (mode === 'smalltalk' && help && /通知|ログイン|パスワード|DM|招待|ブロック|通報/iu.test(help)
        && /届か|来な|できな|方法|どう|設定|忘れ|止ま|教えて/u.test(help)) {
        addQuestion(question);
        addMessage('キメ友AI', '聞かせてくれてありがとう。キメ友の操作については、使い方のチャットで確認しますね。');
        input.value = '';
        switchMode('faq');
        return sendQuestion(help, screen);
      }

      const followUp = /^(?:(?:それ|設定|通知|通知の設定)は?)?(?:もう|すでに)?(?:確認した|試した|オンにした|オンにしてる|オンにしている|オンにしてある|許可した)(?:けど|が|のに)?[、,\s。]*(?:(?:まだ)?(?:通知が?)?(?:来ない|届かない|鳴らない))?[。！!？?]*$/u;
      const hadNotificationProblem = previousTopics.some(topic => ['notifications', 'notification_problem'].includes(topic));
      const explicitProblem = /^(?:通知|通知の設定)(?:は|を)?(?:もう|すでに)?(?:オンにした|オンにしてる|オンにしている|オンにしてある|確認した|許可した)(?:けど|が|のに)[、,\s]*(?:まだ)?(?:通知が?)?(?:来ない|届かない|鳴らない)[。！!？?]*$/u;
      if (mode === 'faq' && (explicitProblem.test(question)
        || (hadNotificationProblem && followUp.test(question)))) {
        addQuestion(question);
        input.value = '';
        askAboutBell();
        return;
      }
    }
    const turn = ++request;
    const talking = mode === 'smalltalk';
    const isCurrent = () => turn === request && available() && session().user?.id === userId;
    addQuestion(question);
    if (!quickTopic) input.value = '';
    setBusy(true);
    status.textContent = talking ? '返事を考えています…' : '回答を探しています…';

    try {
      const { data, error } = await client.functions.invoke('kimetomo-typesafe', {
        body: talking ? { mode: 'smalltalk', message: question, history: talkHistory } : {
          mode: 'faq', message: question, previous_topic: previousTopics.at(-1),
          previous_topics: previousTopics, previous_device: previousDevice,
          screen, quick_topic: quickTopic,
        },
      });
      if (!isCurrent()) return;
      if (error) throw error;
      if (talking && data?.status === 'chatted' && typeof data.answer === 'string') {
        talkHistory = [...talkHistory, { user: question, assistant: data.answer }].slice(-3);
        addMessage('キメ友AI', data.answer);
      } else if (data?.status === 'answered' && isGuideAnswer(data)) {
        finishIntro();
        const extra = isGuideAnswer(data.extra) ? data.extra : null;
        rememberAnswers([data]);
        const reply = addMessage('キメ友AI', data.answer, guideLink(data.guide), data.action, data.options, extra);
        addResolution(reply, data.action ? data : extra ?? data);
      } else if (data?.status === 'multipart' && Array.isArray(data.parts) && data.parts.length) {
        renderParts(data.parts);
      } else if (data?.status === 'clarify' && Array.isArray(data.options)) {
        addMessage('キメ友AI', followUp.clarify, null, null, data.options);
      } else if (Object.hasOwn(followUp, data?.status)) {
        if (data.status === 'unrelated') {
          previousTopics = [];
          previousDevice = null;
        }
        const entry = addMessage('キメ友AI', followUp[data.status]);
        if (data.status === 'unclear') {
          const group = document.createElement('div');
          group.className = 'km-ai-faq-suggestions';
          group.setAttribute('role', 'group');
          group.setAttribute('aria-label', '質問候補');
          addPromptButtons(group, screen, () => entry === log.lastElementChild);
          entry.append(group);
          log.scrollTop = log.scrollHeight;
        }
      } else if (data?.status === 'unmatched') {
        previousTopics = [];
        previousDevice = null;
        addMessage('キメ友AI', noMatch, contactLink);
      } else if (data?.status === 'rate_limited') {
        if (!input.value) input.value = question;
        addMessage('キメ友AI', '少し時間をおいて、もう一度送ってください。');
      } else {
        throw new Error('FAQ unavailable');
      }
    } catch {
      if (isCurrent()) {
        if (!input.value) input.value = question;
        if (talking) addMessage('キメ友AI', 'いまは雑談に返事ができません。少し時間をおいて、もう一度送ってください。');
        else addMessage('キメ友AI', 'いまは回答できません。時間をおいて試すか、使い方ガイドをご覧ください。', {
          href: './guide.html', label: '使い方ガイドを開く',
        });
      }
    } finally {
      if (isCurrent()) {
        setBusy(false);
        status.textContent = '';
      }
    }
  }
})();
