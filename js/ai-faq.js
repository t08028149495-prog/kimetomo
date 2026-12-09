(function () {
  const home = document.getElementById('km-ai-faq-home');
  const KIMETOMO_AI_CHAT_URL = 'https://kimetomo-ai-chat.t08028149495.workers.dev';
  const session = () => window.kmFaqSession?.() ?? {
    client: window.client ?? window.kmDb,
    user: window.current ?? window.kmMe,
  };
  const available = () => document.body.matches('.km-nav-ready, .km-faq-auth-ready') && !!session().user;
  let syncPersonalChat;

  if (home) {
    const panel = document.createElement('section');
    panel.className = 'panel km-ai-panel';
    panel.setAttribute('aria-labelledby', 'km-ai-title');
    panel.innerHTML = `
      <header class="km-ai-heading">
        <img class="km-ai-avatar" src="./ai-tab-avatar.png" width="36" height="36" alt="">
        <h2 id="km-ai-title">キメ友AI</h2>
        <button class="ghost km-ai-close" type="button" data-km-ai-close aria-label="AIチャットを閉じる">×</button>
      </header>
      <div class="km-ai-layout">
        <div data-personal-chat>
          <div class="km-ai-chat-welcome" data-chat-welcome>
            <h3>今日は何を話そう？</h3>
            <p>キメ友の使い方や利用規約、今日あったことや相談。気軽に話しかけてね。</p>
          </div>
          <ol class="km-ai-transcript" role="list" aria-label="キメ友AIとの会話履歴" tabindex="0"></ol>
          <form class="km-ai-composer">
            <label for="km-personal-message" class="km-sr-only">メッセージ</label>
            <textarea id="km-personal-message" rows="2" maxlength="300" required placeholder="メッセージを入力" aria-describedby="km-ai-chat-note"></textarea>
            <button type="submit">送信</button>
          </form>
          <p role="status"></p>
          <details class="small km-ai-feedback" data-chat-feedback hidden>
            <summary>回答の改善に協力する</summary>
            <form>
              <label for="km-ai-feedback-question">キメ友の使い方で、解決しなかったこと</label>
              <p id="km-ai-feedback-note">個人情報を除いて質問を書き直してください。ここに書いた文だけが運営に届きます。運営が確認し、FAQの改善に使います。</p>
              <textarea id="km-ai-feedback-question" rows="2" minlength="5" maxlength="300" required aria-describedby="km-ai-feedback-note"></textarea>
              <button type="submit" class="ghost">質問を運営に送る</button>
            </form>
            <p role="status"></p>
          </details>
          <div data-chat-recovery hidden><a class="km-ai-faq-action" href="./guide.html">使い方ガイドを開く</a></div>
          <p class="small km-ai-chat-note" id="km-ai-chat-note">個人情報や秘密は書かないでね。</p>
          <details class="small km-ai-chat-privacy">
            <summary>会話の送信と保存について</summary>
            <p>返信を作るため、メッセージ、直近3往復の会話、返し方の好みや話題に合う趣味をCloudflareに送ります。</p>
            <p>地域を設定していてニュース取得が有効な場合は、メッセージを送るたびに地域名だけをFree News APIに送り、ニュースの見出しを探します。</p>
            <p>通常の会話はキメ友のサーバーには保存しません。回答の改善に協力するときは、自分で書き直して送った質問だけを運営が確認します。</p>
            <p data-history-policy></p>
          </details>
        </div>
        <aside class="km-ai-tools" aria-label="キメ友AIのサポートメニュー">
          <p class="small"><a href="./guide.html">使い方ガイド</a> · <a href="./terms.html#contact">運営に問い合わせる</a></p>
        </aside>
      </div>
    `;
    home.replaceChildren(panel);
    syncPersonalChat = setupPersonalChat(panel.querySelector('[data-personal-chat]'));
  }

  const hobbyNames = [
    '釣り', '読書', '小説', '映画', '音楽', '料理', 'ゲーム', '旅行', '写真',
    '散歩', 'ランニング', 'キャンプ', '登山', '園芸', '漫画', 'アニメ', 'サッカー', '野球', '筋トレ',
  ];

  function learnPreferences(preferences, message) {
    const next = { ...preferences, interests: [...preferences.interests] };
    for (const sentence of message.normalize('NFKC').split(/[。！？!?\n]+/)) {
      const text = sentence.trim().replace(/(?:です|だよ|なんだ)$/, '');
      for (const topic of hobbyNames) {
        if (['趣味は' + topic, '私の趣味は' + topic, topic + 'が好き', topic + 'が大好き', topic + 'が趣味'].includes(text)) {
          next.interests = [...next.interests.filter(item => item !== topic), topic].slice(-12);
        }
        if ([topic + 'はもう好きじゃない', topic + 'は苦手', topic + 'は趣味じゃない'].includes(text)) {
          next.interests = next.interests.filter(item => item !== topic);
        }
      }
      if (/^(?:返事|返信|回答)(?:は|を)(?:短め|短く|簡潔)(?:で|にして|に)?(?:お願い|お願いします|がいい)?$/.test(text)) next.length = 'short';
      if (/^(?:返事|返信|回答)(?:は|を)(?:詳しく|詳しめ|長め)(?:で|にして|に)?(?:お願い|お願いします|がいい)?$/.test(text)) next.length = 'detailed';
      if (/^(?:返事|返信|回答)(?:は|を)(?:普通|いつも通り)(?:で|にして)?$/.test(text)) delete next.length;
      if (/^(?:敬語|丁寧語)(?:で|で話して|がいい)$/.test(text)) next.tone = 'polite';
      if (/^(?:タメ口|ため口)(?:で|で話して|がいい)$/.test(text)) next.tone = 'casual';
    }
    return next;
  }

  function relevantPreferences(preferences, message) {
    const text = message.normalize('NFKC');
    const interests = preferences.interests.filter(topic =>
      /趣味|好きなこと/.test(text) || text.includes(topic)
    ).slice(-2);
    return { length: preferences.length, tone: preferences.tone, interests };
  }

  function setupPersonalChat(panel) {
    const form = panel.querySelector('form');
    const input = panel.querySelector('textarea');
    const send = form.querySelector('button');
    const policy = panel.querySelector('[data-history-policy]');
    const welcome = panel.querySelector('[data-chat-welcome]');
    const transcript = panel.querySelector('ol');
    const status = panel.querySelector('[role="status"]');
    const recovery = panel.querySelector('[data-chat-recovery]');
    const feedback = panel.querySelector('[data-chat-feedback]');
    const feedbackForm = feedback.querySelector('form');
    const feedbackInput = feedbackForm.querySelector('textarea');
    const feedbackSend = feedbackForm.querySelector('button');
    const feedbackStatus = feedback.querySelector('[role="status"]');
    const limit = 20;
    const prefix = 'km-personal-ai-v1:';
    let mode;
    let account;
    let key;
    let history = [];
    let pending;
    let reporting;

    function read() {
      try {
        const saved = JSON.parse(localStorage.getItem(key));
        if (!Array.isArray(saved?.turns)) return [];
        return saved.turns.filter(turn =>
          typeof turn?.user === 'string' && typeof turn?.assistant === 'string'
        ).slice(-limit);
      } catch {
        return [];
      }
    }

    function readPreferences() {
      try {
        const saved = JSON.parse(localStorage.getItem(key + ':preferences'));
        return {
          interests: Array.isArray(saved?.interests) ? saved.interests.filter(topic => hobbyNames.includes(topic)).slice(-12) : [],
          length: ['short', 'detailed'].includes(saved?.length) ? saved.length : undefined,
          tone: ['polite', 'casual'].includes(saved?.tone) ? saved.tone : undefined,
        };
      } catch {
        return { interests: [] };
      }
    }

    function remember(messages) {
      const previous = readPreferences();
      const next = messages.reduce(learnPreferences, previous);
      if (JSON.stringify(previous) !== JSON.stringify(next)) {
        try {
          localStorage.setItem(key + ':preferences', JSON.stringify(next));
        } catch {
          status.textContent = 'この端末に好みを保存できませんでした。';
        }
      }
      return next;
    }

    function save() {
      try {
        localStorage.setItem(key, JSON.stringify({ turns: history }));
      } catch {
        status.textContent = 'この端末に履歴を保存できませんでした。';
      }
    }

    function syncPolicy() {
      const lite = window.kmLite;
      const next = lite?.ready ? (lite.on ? 'lite' : 'save') : 'pending';
      if (next === mode) return;
      const previous = mode;
      mode = next;
      if (previous === 'save' && mode !== 'save') {
        history = [];
        render();
      }
      if (mode === 'lite') {
        try {
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const item = localStorage.key(i);
            if (item?.startsWith(prefix)) localStorage.removeItem(item);
          }
        } catch {
          status.textContent = 'この端末に保存された履歴を消去できませんでした。';
        }
      }
      if (mode === 'save' && key) {
        const recent = previous === 'pending' ? history : [];
        history = [...read(), ...recent].slice(-limit);
        if (recent.length) {
          save();
          remember(recent.map(turn => turn.user));
        }
        render();
      }
      policy.textContent = {
        pending: 'このブラウザーに履歴を残せるか確認しています。',
        lite: '軽量設定がオンの間は、ページを閉じると会話の履歴が消えます。',
        save: 'このブラウザーには、最近の会話20往復までと、あなたが話した趣味や返し方の好みがアカウントごとに残ります。',
      }[mode];
    }

    function render() {
      welcome.hidden = history.length > 0;
      feedback.hidden = history.length === 0;
      transcript.replaceChildren(...history.map(turn => {
        const row = document.createElement('li');
        const message = document.createElement('p');
        const reply = document.createElement('p');
        const sender = document.createElement('span');
        const assistant = document.createElement('strong');
        message.className = 'km-ai-user-message';
        sender.className = 'km-sr-only';
        sender.textContent = 'あなた：';
        message.append(sender, turn.user);
        reply.className = 'km-ai-reply';
        assistant.textContent = 'キメ友AI';
        reply.append(assistant, turn.assistant);
        row.append(message, reply);
        if (turn.news && typeof turn.news.title === 'string' && typeof turn.news.url === 'string') {
          try {
            const link = new URL(turn.news.url);
            if (link.protocol === 'https:') {
              const card = document.createElement('a');
              card.className = 'km-ai-news-card';
              card.href = link.href;
              card.target = '_blank';
              card.rel = 'noopener noreferrer';
              const timestamp = Date.parse(turn.news.publishedAt || '');
              const date = Number.isFinite(timestamp)
                ? '（' + new Intl.DateTimeFormat('ja-JP', { dateStyle: 'short', timeZone: 'Asia/Tokyo' }).format(new Date(timestamp)) + '）'
                : '';
              card.textContent = '📰 ' + String(turn.news.source || 'ニュース') + date + '：' + turn.news.title.slice(0, 180);
              row.append(card);
            }
          } catch {}
        }
        return row;
      }));
    }

    function syncAccount() {
      syncPolicy();
      const id = available() ? session().user?.id : undefined;
      if (id === account) return;
      account = id;
      key = id ? prefix + id : undefined;
      history = key && mode === 'save' ? read() : [];
      pending = undefined;
      reporting = undefined;
      feedbackInput.value = '';
      feedbackStatus.textContent = '';
      feedbackSend.disabled = false;
      feedbackInput.readOnly = false;
      feedback.open = false;
      send.disabled = false;
      send.textContent = '送信';
      recovery.hidden = true;
      input.value = '';
      status.textContent = '';
      render();
    }

    window.addEventListener('km-lite-result', syncAccount);
    window.addEventListener('storage', event => {
      if (mode !== 'save' || !key || (event.key !== key && event.key !== null)) return;
      history = read();
      render();
    });

    feedbackForm.addEventListener('submit', async event => {
      event.preventDefault();
      syncAccount();
      const { client, user } = session();
      if (!account || !client || !history.length || reporting) return;
      const question = feedbackInput.value.trim();
      if (question.length < 5 || question.length > 300) {
        feedbackStatus.textContent = '質問は5〜300文字で入力してください。';
        return;
      }

      const report = {};
      reporting = report;
      const active = () => reporting === report && available() && session().user?.id === user.id;
      feedbackSend.disabled = true;
      feedbackInput.readOnly = true;
      feedbackStatus.textContent = '送信中…';
      try {
        const { error } = await client.rpc('kimetomo_help_faq_suggest', { p_question: question });
        if (error) throw error;
        if (!active()) return;
        feedbackInput.value = '';
        feedbackStatus.textContent = '質問を受け付けました。ご協力ありがとうございます。';
      } catch (error) {
        if (!active()) return;
        feedbackStatus.textContent = error?.code === 'PT429'
          ? '今日の質問送信は上限に達しました。日本時間の午前9時にリセットされます。'
          : '質問を送れませんでした。少し待ってからもう一度お試しください。';
      } finally {
        if (active()) {
          reporting = undefined;
          feedbackSend.disabled = false;
          feedbackInput.readOnly = false;
        }
      }
    });

    function showSendFailure() {
      status.textContent = '返信を取得できませんでした。少し待ってからもう一度送れます。';
      send.textContent = 'もう一度送る';
      recovery.hidden = false;
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      syncAccount();
      const { client, user } = session();
      const message = input.value.trim();
      if (!key || !client || pending || !message) return;
      const request = {};
      pending = request;
      const active = () => pending === request && available() && session().user?.id === user.id;
      send.disabled = true;
      send.textContent = '送信';
      recovery.hidden = true;
      status.textContent = '返信を待っています…';
      const preferences = mode === 'save' ? relevantPreferences(remember([message]), message) : undefined;
      try {
        const { data: authData, error: authError } = await client.auth.getSession();
        const accessToken = authData?.session?.access_token;
        if (authError || !accessToken) {
          showSendFailure();
          return;
        }
        const response = await fetch(KIMETOMO_AI_CHAT_URL, {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + accessToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ message, history: history.slice(-3), preferences }),
        });
        const data = await response.json();
        if (!active()) return;
        if (response.status === 429 || data?.status === 'daily_limit') {
          status.textContent = '今日は利用上限に達したよ。日本時間の朝9時ごろにリセットされるので、その後また話しかけてね。';
          return;
        }
        if (!response.ok || data?.status !== 'chatted' || typeof data.answer !== 'string') {
          showSendFailure();
          return;
        }
        syncPolicy();
        const turn = { user: message, assistant: data.answer, ...(data.news ? { news: data.news } : {}) };
        history = [...history, turn].slice(-limit);
        status.textContent = '';
        if (mode === 'save') save();
        if (input.value.trim() === message) input.value = '';
        render();
        transcript.scrollTop = transcript.scrollHeight;
      } catch {
        if (active()) showSendFailure();
      } finally {
        if (active()) {
          pending = undefined;
          send.disabled = false;
          if (status.textContent === '返信を待っています…') status.textContent = '';
        }
      }
    });
    return syncAccount;
  }

  function sync() {
    syncPersonalChat?.();
  }

  sync();
  window.addEventListener('km-nav-ready', sync);
  new MutationObserver(sync).observe(document.body, {
    attributes: true,
    attributeFilter: ['class', 'data-km-tab'],
  });
})();
