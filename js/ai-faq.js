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
      <div class="km-quickchat-frame">
        <div id="${containerId}" aria-label="キメ友AIチャット"></div>
        <button class="ghost km-quickchat-close" type="button" data-km-ai-close aria-label="AIチャットを閉じる">×</button>
      </div>
      <p class="small"><a href="./guide.html">使い方ガイド</a> · <a href="./terms.html#contact">運営に問い合わせる</a></p>
    `;
    home.replaceChildren(panel);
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
