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
        <h2 id="km-ai-title">キメ友AIと話そう</h2>
        <button class="ghost km-ai-close" type="button" data-km-ai-close aria-label="AIチャットを閉じる">×</button>
      </header>
      <div class="km-ai-layout">
        <div data-personal-chat>
          <p class="km-ai-chat-welcome" data-chat-welcome>キメ友の使い方も、今日あったことや相談も。気軽に聞いてね。</p>
          <ol class="km-ai-transcript" role="list" aria-label="キメ友AIとの会話履歴" tabindex="0"></ol>
          <form>
            <label for="km-personal-message">メッセージ</label>
            <textarea id="km-personal-message" rows="2" maxlength="300" required aria-describedby="km-ai-chat-note"></textarea>
            <button type="submit">送信</button>
          </form>
          <p role="status"></p>
          <div data-chat-recovery hidden><a class="km-ai-faq-action" href="./guide.html">使い方ガイドを開く</a></div>
          <p class="small km-ai-chat-note" id="km-ai-chat-note">個人情報や秘密は書かないでね。</p>
          <details class="small km-ai-chat-privacy">
            <summary>会話の送信と保存について</summary>
            <p>返信を作るため、メッセージ、直近3往復の会話、返し方の好みや話題に合う趣味をCloudflareに送ります。</p>
            <p>地域を設定していてニュース取得が有効な場合は、メッセージを送るたびに地域名だけをFree News APIに送り、ニュースの見出しを探します。</p>
            <p>会話はキメ友のサーバーには保存しません。</p>
            <p data-history-policy></p>
          </details>
        </div>
        <aside class="km-ai-tools" aria-label="キメ友AIのサポートメニュー">
          <details class="km-ai-guided-help">
            <summary>使い方・利用規約を聞く</summary>
            <form data-help-search>
              <label for="km-help-question">使い方や利用規約についての質問</label>
              <input id="km-help-question" maxlength="300" placeholder="例：DMは何日で消える？">
              <button type="submit">質問する</button>
              <p class="small">質問と直近のやりとりをCloudflareに送り、使い方ガイドや利用規約をもとに答えます。個人情報は入力しないでください。</p>
            </form>
            <div class="km-ai-faq-suggestions">
              <button class="ghost" type="button" data-help="notifications">通知が届かない</button>
              <button class="ghost" type="button" data-help="dm">DMの受け取り方を変えたい</button>
              <button class="ghost" type="button" data-help="safety">ブロック・通報したい</button>
              <button class="ghost" type="button" data-help="bug">画面や投稿がおかしい</button>
              <button class="ghost" type="button" data-help="topic">何を投稿すればいい？</button>
            </div>
            <div data-help-answer></div>
          </details>
          <details class="km-ai-guided-help" data-room-finder>
            <summary>話せる場所を探す</summary>
            <form>
              <label for="km-room-interest">どんな話がしたいですか？</label>
              <input id="km-room-interest" maxlength="80" placeholder="例：雑談、趣味の話">
              <button type="submit">探す</button>
            </form>
            <p role="status"></p>
            <ul></ul>
          </details>
          <p class="small"><a href="./guide.html">使い方ガイド</a> · <a href="./terms.html#contact">運営に問い合わせる</a></p>
        </aside>
      </div>
    `;
    home.replaceChildren(panel);
    setupGuidedHelp(panel.querySelector('.km-ai-guided-help'));
    setupRoomFinder(panel.querySelector('[data-room-finder]'));
    syncPersonalChat = setupPersonalChat(panel.querySelector('[data-personal-chat]'));
  }

  function setupGuidedHelp(help) {
    const answers = {
      push: ['スマホの通知', 'プロフィールと端末の通知設定を確認します。iPhoneはホーム画面に追加したキメ友のアイコンから開いてください。', '通知の確認手順を開く', 'km-push-help'],
      email: ['メール通知', 'プロフィールでメール通知の登録状態を確認してください。登録確認メールが届かないときは、迷惑メールフォルダも確認してください。', 'メール通知の設定を開く', 'km-email-box'],
      dm: ['DMの受け取り方', '「自分から送った相手からだけ受け取る」を選ぶと、知らない人から急にDMが届くことを防げます。', 'DMの受信設定を開く', 'km-dm-policy'],
      safety: ['ブロック・通報', '相手のアイコンを押してプロフィールを開きます。相手の投稿や通知を避けたいときは「ブロック」、運営に知らせたいときは「通報」を選びます。', '安心して使うためのガイド', './guide.html#safety'],
      bug: ['不具合の報告', '画面を開き直しても直らないときは、不具合の報告フォームに、どの画面で何をしたときに起きたかを書いてください。', '不具合の報告フォームを開く', 'km-bug-fold'],
    };
    const nextSteps = {
      push: [
        '端末やブラウザーの設定で、キメ友の通知が許可されているか確認してください。',
        '特定の通知だけ届かない場合は、「通知する内容を選ぶ」でその項目がオンか確認してください。',
      ],
      email: [
        '確認メールが見つからなければ、メール通知の設定から確認メールをもう一度送ってください。',
        '登録済みの場合は、受け取りたい通知（コメント・返信、DM）のチェックを確認してください。',
      ],
      dm: [
        '受信設定を選び直したら、設定欄に表示されるメッセージを確認してください。',
        '特定の相手から受け取りたい場合は、自分からその相手に一度DMを送ると、返事を受け取れます。',
      ],
      safety: [
        'ブロックできたか確認するには、プロフィールの「安心の設定」から「ブロックしたユーザーを管理」を開いてください。',
        '通報ボタンが見つからない場合は、運営への問い合わせに、どの画面で困ったかを書いてください。',
      ],
      bug: [
        '同じ操作でまた起きる場合は、報告フォームに画面名と押したボタン、表示されたエラーを書いてください。',
        '報告フォームも開けない場合は、下のリンクから運営へ問い合わせてください。',
      ],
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

    const form = help.querySelector('[data-help-search]');
    const input = form.querySelector('input');
    let request = 0;
    let originScreen;
    if (document.body.dataset.kmTab === 'ai' || new URLSearchParams(location.search).get('tab') === 'ai') {
      const referrer = document.referrer && new URL(document.referrer);
      if (referrer && referrer.origin === location.origin && referrer.pathname === '/dm.html') originScreen = 'dm';
    }
    const trackScreen = () => {
      const tab = document.body.dataset.kmTab;
      if (['timeline', 'chat', 'dm', 'profile', 'blocked'].includes(tab)) originScreen = tab;
    };
    trackScreen();
    new MutationObserver(trackScreen).observe(document.body, {
      attributes: true, attributeFilter: ['data-km-tab'],
    });

    function showNextSteps(feedback, topic) {
      if (!Object.hasOwn(nextSteps, topic)) return;
      const steps = document.createElement('ol');
      for (const instruction of nextSteps[topic]) {
        const step = document.createElement('li');
        step.textContent = instruction;
        steps.append(step);
      }
      feedback.append(steps);
    }

    async function sendUnresolved(feedback, status, active, client, topic, revision, retry) {
      if (!active()) return;
      if (retry) retry.disabled = true;
      status.textContent = '案内の改善に向けて送信中…';
      try {
        const { data, error } = await client.rpc('kimetomo_help_faq_unresolved', {
          p_topic: topic, p_revision: revision,
        });
        if (!active()) return;
        if (error) throw error;
        status.textContent = data ? '報告を受け付けました。' : '案内が更新されました。';
        retry?.remove();
        if (!data) feedback.append(button('新しい案内を読む', () => show(topic)));
      } catch {
        if (!active()) return;
        status.textContent = '報告を送信できませんでした。';
        if (retry) retry.disabled = false;
        else {
          const retryButton = button('報告をもう一度送る', () =>
            sendUnresolved(feedback, status, active, client, topic, revision, retryButton));
          feedback.append(retryButton);
        }
      }
    }

    let helpHistory = [];
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const { client, user } = session();
      const question = input.value.trim();
      if (!available() || !client || !question) return;
      const run = ++request;
      const status = document.createElement('div');
      status.setAttribute('role', 'status');
      status.textContent = '案内を確認しています…';
      output.replaceChildren(status);
      const active = () => run === request && available() && session().user?.id === user.id;
      try {
        const { data: auth, error } = await client.auth.getSession();
        if (error || !auth?.session?.access_token) throw new Error('unauthorized');
        const response = await fetch(KIMETOMO_AI_CHAT_URL, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + auth.session.access_token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: question, history: helpHistory.slice(-3), mode: 'help' }),
        });
        const reply = await response.json();
        if (!active()) return;
        if (response.status === 429) {
          status.textContent = '今日は利用上限に達しました。日本時間の朝9時ごろにリセットされます。下の使い方ガイドも利用できます。';
          return;
        }
        if (!response.ok || reply?.status !== 'chatted' || typeof reply.answer !== 'string') throw new Error('unavailable');
        helpHistory = [...helpHistory, { user: question, assistant: reply.answer }].slice(-3);
        const answer = document.createElement('p');
        answer.style.whiteSpace = 'pre-wrap';
        answer.textContent = reply.answer;
        status.replaceChildren(answer, link('使い方ガイド', './guide.html'), document.createTextNode(' · '), link('利用規約・問い合わせ', './terms.html#contact'));
      } catch {
        if (active()) {
          status.replaceChildren(document.createTextNode('返信を取得できませんでした。もう一度質問するか、'), link('使い方ガイドを開く', './guide.html'));
        }
      }
    });
    let owner;
    new MutationObserver(() => {
      const userId = available() ? session().user?.id : undefined;
      if (owner === userId) return;
      if (owner !== undefined) originScreen = undefined;
      owner = userId;
      trackScreen();
      request++;
      input.value = '';
      helpHistory = [];
      output.replaceChildren();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

    async function show(topic) {
      const run = ++request;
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
        text.textContent = '案内を読み込み中…';
        output.append(text);
        title.focus();
        const { client, user } = session();
        const active = () => run === request && available() && session().user?.id === user?.id;
        let faq;
        try {
          const { data, error } = await client.from('kimetomo_help_faq')
            .select('answer,revision').eq('topic', topic).single();
          if (!error) faq = data;
        } catch {
          // Keep the built-in guide available if the FAQ cannot be loaded.
        }
        if (!active()) return;
        text.className = 'km-faq-answer';
        text.textContent = faq?.answer ?? instructions;
        const action = destination.startsWith('./')
          ? link(label, destination)
          : button(label, () => focusTarget('profile', destination));
        const feedback = document.createElement('div');
        feedback.className = 'km-ai-faq-suggestions';
        const respond = (resolved) => {
          const heading = document.createElement(resolved ? 'p' : 'h4');
          heading.tabIndex = -1;
          heading.textContent = resolved ? '解決しました。' : '次に試せること';
          feedback.classList.remove('km-ai-faq-suggestions');
          feedback.replaceChildren(heading);
          if (!resolved) {
            showNextSteps(feedback, topic);
            feedback.append(link('それでも解決しない場合は運営に問い合わせる', './terms.html#contact'));
            if (faq) {
              const status = document.createElement('p');
              status.setAttribute('role', 'status');
              feedback.append(status);
              sendUnresolved(feedback, status, active, client, topic, faq.revision);
            }
          }
          heading.focus();
        };
        feedback.append(button('解決した', () => respond(true)), button('まだ困っている', () => respond(false)));
        output.append(action, feedback);
        return;
      }
      title.focus();
    }

    help.querySelectorAll('[data-help]').forEach((el) => {
      el.addEventListener('click', () => show(el.dataset.help));
    });
  }

  function setupRoomFinder(panel) {
    const form = panel.querySelector('form');
    const input = form.querySelector('input');
    const submit = form.querySelector('button');
    const status = panel.querySelector('[role="status"]');
    const list = panel.querySelector('ul');
    const normalize = (text) => text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,
      (letter) => String.fromCharCode(letter.charCodeAt(0) - 96));
    const topics = [
      ['雑談', 'おしゃべり', '誰かと話', '気軽', 'ゆるく', '自由', '共通'],
      ['趣味', '好きなこと'],
      ['音楽', '曲', 'アーティスト'],
      ['ゲーム', 'げーむ'],
      ['自己紹介', 'はじめまして', '初心者'],
    ].map((group) => group.map(normalize));
    let request = 0;
    let userId;
    function resetAfterSessionChange() {
      if (!userId || (available() && session().user?.id === userId)) return;
      request++;
      userId = undefined;
      input.value = '';
      status.textContent = '';
      list.replaceChildren();
      submit.disabled = false;
    }
    window.addEventListener('km-nav-ready', resetAfterSessionChange);
    new MutationObserver(resetAfterSessionChange).observe(document.body, { attributes: true, attributeFilter: ['class'] });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const { client, user } = session();
      if (!available() || !client || !user?.id) return;
      userId = user.id;
      const run = ++request;
      const active = () => run === request && available() && session().user?.id === user.id;
      const interest = normalize(input.value.trim());
      const words = interest.split(/[\s、,。・]+/).map((word) => word.replace(/(?:について話したい|の話がしたい|を話したい|話したい|したい|の話|について)$/u, '')).filter(Boolean);
      const related = topics.filter((group) => group.some((word) => interest.includes(word))).flat();
      function match(text) {
        const normalized = normalize(text);
        if (words.some((word) => normalized.includes(word))) return 2;
        return related.some((word) => normalized.includes(word)) ? 1 : 0;
      }
      submit.disabled = true;
      list.replaceChildren();
      status.textContent = 'ルームと最近の投稿を探しています…';
      try {
        const recentSince = new Date(Date.now() - 7 * 86400000).toISOString();
        const [members, posts] = await Promise.all([
          client.from('circle_room_members').select('room_id').eq('user_id', user.id),
          client.from('kimetomo_timeline_posts').select('id,body,author_id')
            .gte('created_at', recentSince).order('created_at', { ascending: false }).limit(60),
        ]);
        if (members.error || posts.error) throw members.error || posts.error;
        if (!active()) return;
        const ids = [...new Set(members.data.map((row) => row.room_id))];
        const rooms = ids.length ? await client.from('circle_rooms').select('id,name').in('id', ids) : { data: [] };
        if (rooms.error) throw rooms.error;
        if (!active()) return;
        const candidates = rooms.data.map((room) => ({ room, score: match(room.name) }))
          .sort((a, b) => b.score - a.score).slice(0, 6);
        const roomResults = await Promise.all(candidates.map(async (candidate) => {
          const activity = await client.from('circle_messages').select('created_at')
            .eq('room_id', candidate.room.id).gte('created_at', recentSince).limit(1);
          return { ...candidate, recent: !activity.error && !!activity.data?.length };
        }));
        if (!active()) return;
        const postResults = posts.data
          .filter((post) => post.author_id !== user.id && !window.kmIsBlocked?.(post.author_id)
            && !window.kmIsMuted?.(post.author_id) && post.body?.trim() && post.body !== KM_IMAGE_ONLY)
          .map((post) => ({ post, score: match(post.body), recent: true }));
        const all = [...roomResults, ...postResults];
        const matching = all.filter(({ score }) => score > 0);
        const results = (matching.length ? matching : all)
          .sort((a, b) => b.score - a.score || Number(b.recent) - Number(a.recent)).slice(0, 3);
        status.textContent = !results.length ? '案内できる場所が見つかりませんでした。'
          : matching.length ? '話題に近いルームや投稿です。'
          : interest ? '話題に近い候補が見つからなかったため、参加中のルームや最近の投稿を表示します。'
          : '参加中のルームや最近の投稿です。';
        for (const { room, post, score, recent } of results) {
          const item = document.createElement('li');
          if (post) {
            const open = document.createElement('a');
            open.href = './?post=' + encodeURIComponent(post.id);
            const excerpt = post.body.trim().replace(/\s+/g, ' ');
            open.textContent = excerpt.length > 70 ? excerpt.slice(0, 70) + '…' : excerpt;
            const details = document.createElement('small');
            details.textContent = score ? '話題に近い最近の投稿' : '最近のタイムライン投稿';
            item.append(open, document.createElement('br'), details);
            list.append(item);
            continue;
          }
          const open = document.createElement('button');
          open.type = 'button';
          open.className = 'ghost';
          open.textContent = room.name;
          open.addEventListener('click', async () => {
            if (!active()) return;
            if (normalize(input.value.trim()) !== interest) {
              form.requestSubmit();
              return;
            }
            open.disabled = true;
            try {
              const { data, error } = await client.from('circle_room_members').select('room_id')
                .eq('user_id', user.id).eq('room_id', room.id).maybeSingle();
              if (!active()) return;
              if (error || !data) {
                status.textContent = 'このルームを開けませんでした。もう一度探してください。';
                return;
              }
              window.kmChatTargetRoom = String(room.id);
              document.querySelector('.km-bottom-nav [data-km-go="chat"]')?.click();
              await loadRooms({ fresh: true });
            } catch {
              if (active()) status.textContent = 'ルームの読み込みに失敗しました。';
            } finally {
              open.disabled = false;
            }
          });
          item.append(open);
          if (score || recent) {
            const details = document.createElement('small');
            details.textContent = [score && 'ルーム名が希望の話題に近い', recent && '直近7日間に会話あり'].filter(Boolean).join('・');
            item.append(details);
          }
          list.append(item);
        }
      } catch {
        if (active()) status.textContent = '候補を取得できませんでした。時間をおいてお試しください。';
      } finally {
        if (active()) submit.disabled = false;
      }
    });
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
    const limit = 20;
    const prefix = 'km-personal-ai-v1:';
    let mode;
    let account;
    let key;
    let history = [];
    let pending;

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
      transcript.replaceChildren(...history.map(turn => {
        const row = document.createElement('li');
        const message = document.createElement('p');
        const reply = document.createElement('p');
        message.className = 'km-ai-user-message';
        message.textContent = 'あなた：' + turn.user;
        reply.className = 'km-ai-reply';
        reply.textContent = 'キメ友AI：' + turn.assistant;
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
