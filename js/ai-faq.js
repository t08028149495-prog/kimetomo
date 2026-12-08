(function () {
  const home = document.getElementById('km-ai-faq-home');
  const session = () => window.kmFaqSession?.() ?? {
    client: window.client ?? window.kmDb,
    user: window.current ?? window.kmMe,
  };
  const available = () => document.body.matches('.km-nav-ready, .km-faq-auth-ready') && !!session().user;
  const scenarioId = 'y8gfoizekq';
  const containerId = 'km-quickchat-embedded';
  let quickchatLoaded = false;

  if (home) {
    const panel = document.createElement('section');
    panel.className = 'panel km-quickchat-panel';
    panel.setAttribute('aria-labelledby', 'km-quickchat-title');
    panel.innerHTML = `
      <h2 id="km-quickchat-title">キメ友AI</h2>
      <p class="small km-quickchat-privacy">このチャットの質問はQuickchat AIに送信されます。AIは個別のアカウント状態を確認できません。パスワード、認証コード、その他の個人情報は入力しないでください。</p>
      <details class="km-ai-guided-help">
        <summary>よくある困りごと</summary>
        <div class="km-ai-faq-suggestions">
          <button class="ghost" type="button" data-help="notifications">通知が届かない</button>
          <button class="ghost" type="button" data-help="dm">DMの受け取り方を変えたい</button>
          <button class="ghost" type="button" data-help="safety">ブロック・通報したい</button>
          <button class="ghost" type="button" data-help="bug">画面や投稿がおかしい</button>
          <button class="ghost" type="button" data-help="topic">何を投稿すればいい？</button>
        </div>
        <div data-help-answer></div>
      </details>
      <div class="km-quickchat-frame">
        <div id="${containerId}" aria-label="キメ友AIチャット"></div>
        <button class="ghost km-quickchat-close" type="button" data-km-ai-close aria-label="AIチャットを閉じる">×</button>
      </div>
      <p class="small"><a href="./guide.html">使い方ガイド</a> · <a href="./terms.html#contact">運営に問い合わせる</a></p>
    `;
    home.replaceChildren(panel);
    setupGuidedHelp(panel.querySelector('.km-ai-guided-help'));
  }

  function setupGuidedHelp(help) {
    const answers = {
      push: ['スマホの通知', 'プロフィールと端末の通知設定を確認します。iPhoneはホーム画面に追加したキメ友のアイコンから開いてください。', '通知の確認手順を開く', 'km-push-help'],
      email: ['メール通知', 'プロフィールでメール通知の登録状態を確認してください。登録確認メールが届かないときは、迷惑メールフォルダも確認してください。', 'メール通知の設定を開く', 'km-email-box'],
      dm: ['DMの受け取り方', '「自分から送った相手からだけ受け取る」を選ぶと、知らない人から急にDMが届くことを防げます。', '安心の設定を開く', 'km-safety-box'],
      safety: ['ブロック・通報', '相手のアイコンを押してプロフィールを開きます。相手の投稿や通知を避けたいときは「ブロック」、運営に知らせたいときは「通報」を選びます。', '安心して使うためのガイド', './guide.html#safety'],
      bug: ['不具合の報告', '画面を開き直しても直らないときは、不具合の報告フォームに、どの画面で何をしたときに起きたかを書いてください。', '不具合の報告フォームを開く', 'km-bug-fold'],
    };
    const output = help.querySelector('[data-help-answer]');

    function button(label, action) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'ghost';
      el.textContent = label;
      el.addEventListener('click', action);
      return el;
    }

    function link(label, href) {
      const el = document.createElement('a');
      el.className = 'km-ai-faq-action';
      el.href = href;
      el.textContent = label;
      return el;
    }

    function focusTarget(tab, id) {
      document.querySelector('.km-bottom-nav [data-km-go="' + tab + '"]')?.click();
      const target = document.getElementById(id);
      if (!target || window.kmActiveTab !== tab) return false;
      for (let node = target; node; node = node.parentElement?.closest('details')) {
        if (node.matches('details')) node.open = true;
      }
      requestAnimationFrame(() => {
        if (tab === 'timeline') return;
        (target.querySelector('summary') ?? target).focus({ preventScroll: true });
        target.scrollIntoView({ block: 'start' });
      });
      return true;
    }

    function show(topic) {
      const title = document.createElement('h3');
      title.tabIndex = -1;
      output.replaceChildren(title);
      if (topic === 'notifications') {
        title.textContent = 'どの通知が届きませんか？';
        const choices = document.createElement('div');
        choices.className = 'km-ai-faq-suggestions';
        choices.append(button('スマホの通知', () => show('push')), button('メール通知', () => show('email')));
        output.append(choices);
      } else if (topic === 'topic') {
        title.textContent = '今日のお題';
        const prompt = document.createElement('p');
        prompt.textContent = document.getElementById('km-topic-text')?.textContent || 'タイムラインでお題を選べます。';
        const use = button('このお題を投稿欄に入れる', () => {
          if (focusTarget('timeline', 'km-topic-use')) document.getElementById('km-topic-use').click();
        });
        const next = button('別のお題を見る', () => {
          document.getElementById('km-topic-next')?.click();
          show('topic');
        });
        const actions = document.createElement('div');
        actions.className = 'km-ai-faq-suggestions';
        actions.append(use, next);
        output.append(prompt, actions);
      } else {
        const [heading, instructions, label, destination] = answers[topic];
        title.textContent = heading;
        const text = document.createElement('p');
        text.textContent = instructions;
        const action = destination.startsWith('./')
          ? link(label, destination)
          : button(label, () => focusTarget('profile', destination));
        const feedback = document.createElement('div');
        feedback.className = 'km-ai-faq-suggestions';
        const respond = (resolved) => {
          const status = document.createElement('p');
          status.tabIndex = -1;
          status.textContent = resolved ? '解決しました。' : '案内で解決しない場合は、運営に相談できます。';
          feedback.replaceChildren(status);
          if (!resolved) feedback.append(link('運営に問い合わせる', './terms.html#contact'));
          status.focus();
        };
        feedback.append(button('解決した', () => respond(true)), button('まだ困っている', () => respond(false)));
        output.append(text, action, feedback);
      }
      title.focus();
    }

    help.querySelectorAll('[data-help]').forEach((el) => {
      el.addEventListener('click', () => show(el.dataset.help));
    });
  }

  function makeQuickchatEmbed() {
    if (!home || quickchatLoaded || !available() || window.kmActiveTab !== 'ai') return;
    quickchatLoaded = true;

    // Quickchat's official inline Embed loader. No account IDs or other member data are sent.
    (function (e, a, d, i, c, t = a.createElement(d)) {
      e[c] = e[c] || function () { (e[c].q = e[c].q || []).push(arguments); };
      t.src = i;
      t.async = true;
      a.body.insertAdjacentElement('beforeend', t);
    })(window, document, 'script', 'https://bubble.quickchat.ai/chat.js', '_quickchat');
    window._quickchat('containerId', containerId);
    window._quickchat('init', scenarioId);
  }

  const launcher = document.createElement('a');
  launcher.className = 'km-ai-faq-launch';
  launcher.href = './?tab=ai';
  launcher.setAttribute('aria-label', 'キメ友AIに質問する');
  launcher.textContent = 'AIに聞く';
  document.body.append(launcher);

  function sync() {
    const isAvailable = available();
    launcher.hidden = !isAvailable || (home && window.kmActiveTab === 'ai');
    makeQuickchatEmbed();
  }

  sync();
  window.addEventListener('km-nav-ready', sync);
  new MutationObserver(sync).observe(document.body, {
    attributes: true,
    attributeFilter: ['class', 'data-km-tab'],
  });
})();
