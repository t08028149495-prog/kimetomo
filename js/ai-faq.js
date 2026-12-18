(function () {
  const home = document.getElementById('km-ai-faq-home');
  const KIMETOMO_AI_CHAT_URL = 'https://kimetomo-ai-chat.t08028149495.workers.dev';
  const maxMessageLength = 1200;
  const session = () => window.kmFaqSession?.() ?? {
    client: window.client ?? window.kmDb,
    user: window.current ?? window.kmMe,
  };
  const newTopic = /^(?:ところで|話(?:題)?を?変|別の話|別件|話は変わ)/u;
  const startPractice = /(?:練習|ロールプレイ)(?:を|が)?(?:し(?:たい|よう|て|ます)|する|始め(?:たい|て|る)|お願い)(?:です|ください|します)?[。！!？?]*$/u;
  const endPractice = /^(?:(?:(?:会話の)?練習|ロールプレイ)(?:を)?(?:終(?:わり|わる|わって|了|えて|える)|やめ(?:る|たい|て))|ここまで|練習終了)[。！!？?]*$/u;
  const available = () => (document.body.matches('.km-nav-ready, .km-faq-auth-ready')
    || document.getElementById('km-dm-ai-dialog')?.open === true) && !!session().user;
  let syncPersonalChat;
  let draftTarget;
  let refreshDraft;
  let clearDraft;
  window.kmStartAiDraft = target => {
    const owner = session().user?.id;
    if (!owner || !home || typeof target.input?.value !== 'string') return;
    if (target.kind === 'dm') window.kmAiEngagement?.dismissIntro?.();
    clearDraft?.();
    target.open();
    draftTarget = { ...target, owner, original: target.input.value };
    refreshDraft?.(draftTarget);
  };
  window.kmEndAiDraft = () => {
    draftTarget = undefined;
    clearDraft?.();
  };
  document.addEventListener('click', event => {
    if (!draftTarget || draftTarget.kind === 'dm') return;
    const nav = event.target.closest?.('.km-bottom-nav [data-km-go]');
    if (event.target.closest?.('[data-km-ai-close]') || (nav && nav.dataset.kmGo !== 'ai')) window.kmEndAiDraft();
  });

  if (home) {
    const panel = document.createElement('section');
    panel.className = 'panel km-ai-panel';
    panel.setAttribute('aria-labelledby', 'km-ai-title');
    panel.innerHTML = `
      <header class="km-ai-heading">
        <img class="km-ai-avatar" src="./ai-tab-avatar.png" width="36" height="36" alt="">
        <h2 id="km-ai-title">キメ友AI</h2>
        <button class="ghost km-ai-conversations-button" type="button" data-chat-history aria-label="会話の履歴を開く" aria-haspopup="dialog">会話</button>
        <button class="ghost km-ai-close" type="button" data-km-ai-close aria-label="AIチャットを閉じる">×</button>
      </header>
      <div class="km-ai-layout">
        <div data-personal-chat>
          <div class="km-ai-chat-welcome" data-chat-welcome>
            <div class="km-ai-welcome-portrait" aria-hidden="true"><img src="./ai-tab-avatar.png" width="116" height="116" alt=""></div>
            <h3>今日はどんな一日だった？</h3>
            <p>暇なときの雑談、恋愛や人間関係の相談、DMの返信や投稿文、キメ友の使い方。気軽に話しかけてね。</p>
            <button type="button" class="ghost km-ai-example" data-chat-example></button>
          </div>
          <ol class="km-ai-transcript" role="list" aria-label="キメ友AIとの会話履歴" tabindex="0"></ol>
          <form class="km-ai-composer">
            <label for="km-personal-message" class="km-sr-only">メッセージ</label>
            <textarea id="km-personal-message" rows="2" maxlength="${maxMessageLength}" required placeholder="メッセージを入力" aria-describedby="km-ai-chat-note"></textarea>
            <div class="km-ai-input-tools">
              <button class="ghost km-ai-image-button" type="button" data-ai-image aria-label="操作を聞きたい画面のスクショを選ぶ" title="スクショで操作を聞く">スクショ</button>
            </div>
            <button type="submit">送信</button>
            <button type="button" class="ghost" data-chat-stop hidden>停止</button>
            <input type="file" accept="image/png,image/jpeg,image/webp" data-ai-image-file hidden>
          </form>
          <div class="km-ai-image-preview" data-ai-image-preview hidden>
            <img alt="送信する範囲"><button type="button" class="ghost">スクショを外す</button>
          </div>
          <dialog class="km-ai-faq-dialog km-ai-crop" aria-label="スクショの送信範囲を選ぶ">
            <p>左・右・上・下を調整して、質問に必要な所だけ残してください。</p>
            <canvas role="img" aria-label="明るい部分が送信範囲です"></canvas>
            <div class="km-ai-crop-edges">
              <label>左<input type="range" min="0" max="98" value="0"></label>
              <label>右<input type="range" min="2" max="100" value="100"></label>
              <label>上<input type="range" min="0" max="98" value="0"></label>
              <label>下<input type="range" min="2" max="100" value="100"></label>
            </div>
            <p class="small">名前、DM、認証コードが写っていないか確認してください。選んだ範囲は、回答のためCloudflareに送ります。</p>
            <div class="km-ai-crop-actions"><button type="button" class="ghost" data-ai-crop-close>やめる</button><button type="button" data-ai-crop-apply>この範囲を添付</button></div>
          </dialog>
          <p role="status"></p>
          <dialog class="km-ai-faq-dialog km-ai-conversations" aria-labelledby="km-ai-conversations-title">
            <div class="km-ai-conversations-heading">
              <h3 id="km-ai-conversations-title">会話の履歴</h3>
              <button class="ghost" type="button" data-chat-history-close>閉じる</button>
            </div>
            <p class="small" data-chat-history-policy></p>
            <button type="button" class="km-ai-new-chat" data-new-chat>＋ 新しい会話</button>
            <div data-chat-history-saved hidden>
              <label for="km-ai-history-search" class="km-sr-only">会話を探す</label>
              <input id="km-ai-history-search" type="search" placeholder="会話の内容から探す" autocomplete="off">
              <ul class="km-ai-chat-list" data-chat-list></ul>
            </div>
            <p class="small" role="status" data-chat-history-status></p>
          </dialog>
          <button type="button" class="ghost" data-practice-end hidden>練習を終える</button>
          <div data-saved-post-results hidden></div>
          <details class="small km-ai-feedback" data-chat-feedback hidden>
            <summary>回答の改善に協力する</summary>
            <div data-chat-rating hidden>
              <p>この回答は役に立ちましたか？ 評価を送ると、質問の種類と評価が今後の案内の改善に使われます。</p>
              <button type="button" class="ghost" data-helpful="yes">役に立った</button>
              <button type="button" class="ghost" data-helpful="no">役に立たなかった</button>
              <p role="status"></p>
            </div>
            <form>
              <label for="km-ai-feedback-question">キメ友の使い方で、解決しなかったこと</label>
              <p id="km-ai-feedback-note">個人情報を除いて質問を書き直してください。ここに書いた文だけが運営に届きます。運営が確認し、FAQの改善に使います。</p>
              <textarea id="km-ai-feedback-question" rows="2" minlength="5" maxlength="300" required aria-describedby="km-ai-feedback-note"></textarea>
              <button type="submit" class="ghost">質問を運営に送る</button>
            </form>
            <p role="status" data-chat-suggestion-status></p>
          </details>
          <div data-chat-recovery hidden><a class="km-ai-faq-action" href="./guide.html">使い方ガイドを開く</a></div>
          <p class="small km-ai-chat-note" id="km-ai-chat-note">1回に1,200文字まで。個人情報や秘密は書かないでね。</p>
          <p class="small km-ai-chat-note" data-continuation-hint hidden></p>
          <details class="small km-ai-chat-privacy">
            <summary>会話の送信と保存について</summary>
            <p>返信を作るため、メッセージ、直近3往復と同じ会話中の前の発言の一部、返し方の好みや話題に合う趣味をCloudflareに送ります。会話の練習は、この画面を開いている間だけです。</p>
            <p>通常の会話はキメ友のサーバーには保存しません。利用状況の改善のため、アカウントごとにAIタブを開いた日、メッセージを送信した日、受付回数を30日間記録し、管理者向けに集計します。初回の案内を出し直さないため、案内を閉じたことや利用したことをアカウントに記録します。評価を送ると、質問の種類、案内の出し方、評価を今後の案内に使います。同じ人の評価を重ねて数えないよう、アカウントから作った照合用の値も記録します。これらの評価の記録は28日が過ぎたら順次削除します。書き直して運営に送った質問は、運営が確認してFAQの改善に使います。</p>
            <p>AIはサーバーで受け付けた質問の種類、返信できたかどうか、公開資料を検索して回答できたかどうか、説明の仕方についての希望を集計し、次の回答に生かします。希望の重複を防ぐため、質問の種類ごとにアカウントから作った照合用の値を使います。自動学習の記録は28日が過ぎたら順次削除します。</p>
            <p data-history-policy></p>
            <p>「今日は聞いてほしい」は開いている間の希望として扱います。「これからもまず聞いてほしい」のように伝えると、普段の好みとしてこのブラウザーに残せます。「好みを忘れて」と送ると消せます。</p>
            <p>「この話、次も続けたい」と送ると、直近の会話から短いメモを作ってこのブラウザーに残せます。メモは新しい順に5件までです。「前の話の続き」や「釣りの話の続き」で呼び出せます。呼び出したメモは返答を作るためにCloudflareに送ります。「続きのメモを見せて」「続きのメモを全部消して」も使えます。</p>
          </details>
        </div>
        <aside class="km-ai-tools" aria-label="キメ友AIのサポートメニュー">
          <p class="small"><a href="./guide.html">使い方ガイド</a> · <a href="./terms.html#contact">運営に問い合わせる</a></p>
        </aside>
      </div>
    `;
    home.replaceChildren(panel);
    syncPersonalChat = setupPersonalChat(panel.querySelector('[data-personal-chat]'), panel.querySelector('[data-chat-history]'));
  }

  const profileBio = document.getElementById('my-profile-bio');
  const profileEdit = document.getElementById('km-profile-edit');
  if (profileBio && profileEdit) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.textContent = 'AIで自己紹介文を考える';
    button.classList.add('km-ai-draft-link');
    profileBio.after(button);
    button.addEventListener('click', () => window.kmStartAiDraft({
      kind: 'profile', input: profileBio,
      valid: () => available() && window.kmActiveTab === 'ai' && !profileEdit.classList.contains('hide'),
      open: () => window.kmOpenAiFromTimeline?.(),
      close: () => document.querySelector('.km-bottom-nav [data-km-go="profile"]')?.click(),
    }));
  }

  const hobbyNames = [
    '釣り', '読書', '小説', '映画', '音楽', '料理', 'ゲーム', '旅行', '写真',
    '散歩', 'ランニング', 'キャンプ', '登山', '園芸', '漫画', 'アニメ', 'サッカー', '野球', '筋トレ',
  ];

  const replyPreferences = [
    ['length', 'short', /^(?:(?:返事|返信|回答)(?:は|を))?(?:少し|ちょっと|もう少し)?(?:短め|短く|簡潔)(?:で|にして|に)?$/],
    ['length', 'detailed', /^(?:(?:返事|返信|回答)(?:は|を))?(?:少し|もう少し)?(?:詳しく|詳しめ|長め)(?:で|にして|に|教えて)?$/],
    ['length', null, /^(?:返事|返信|回答)(?:は|を)(?:普通|いつも通り)(?:で|にして)?$/],
    ['tone', 'polite', /^(?:敬語|丁寧語|丁寧な言葉)(?:で(?:話して|答えて|返して)?|がいい)$/],
    ['tone', 'casual', /^(?:タメ口|ため口|フランク)(?:で(?:話して|答えて|返して)?|がいい)$/],
    ['tone', null, /^(?:口調|話し方)(?:は|を)(?:普通|いつも通り|おまかせ)(?:で|にして)?$/],
    ['approach', 'listen', /^(?:相談(?:では|のときは)|今は)?(?:まずは?|ただ)?(?:話(?:を|だけ)?|気持ちを)?聞いて(?:ほしい|欲しい|くれる)?$/],
    ['approach', 'advice', /^(?:相談(?:では|のときは))?(?:アドバイス|助言|提案)(?:も|が|を)?(?:ほしい|欲しい|して|聞きたい)?$/],
    ['approach', null, /^(?:相談の返し方|相談への返事)(?:は|を)(?:普通|いつも通り|おまかせ)(?:で|にして)?$/],
  ];

  function preferenceChanges(message) {
    const normalized = message.normalize('NFKC');
    const future = /^(?:これから|今後|次から|次回から|普段は|いつも|毎回)(?:は|も)?[、, ]*/;
    const current = /^(?:今日|この会話|この話|今)(?:は|だけ|の間は)[、, ]*/;
    const thisReply = /^(?:今回|この返事|この回答)(?:は|だけ|だけは)[、, ]*/;
    const changes = [];
    let scope = '';
    for (const sentence of normalized.match(/[^。!?\n]+[!?]?/g) || []) {
      if (sentence.endsWith('?')) continue;
      let text = sentence.replace(/!$/, '').trim();
      if (future.test(text)) {
        scope = 'future';
        text = text.replace(future, '');
      } else if (thisReply.test(text)) {
        scope = 'reply';
        text = text.replace(thisReply, '');
      } else if (current.test(text)) {
        scope = 'current';
        text = text.replace(current, '');
      }
      text = text.replace(/(で)?(?:お願い(?:します)?|ください)ね?$/, '$1')
        .replace(/^(相談(?:では|のときは))[、,] */, '$1');
      for (const [field, value, pattern] of replyPreferences) {
        if (!pattern.test(text)) continue;
        const once = scope === 'reply' || (!scope && field === 'length' && /教えて$/.test(text));
        const generalAdvice = /^(?:相談では|相談のときは)/.test(text);
        const temporary = once || scope === 'current' || (field === 'approach' && scope !== 'future' && !generalAdvice);
        changes.push({ field, value, temporary, once });
      }
      if (scope === 'current' || scope === 'reply') continue;
      text = text.replace(/(?:です|だよ|なんだ)$/, '');
      for (const topic of hobbyNames) {
        if (['趣味は' + topic, '私の趣味は' + topic, topic + 'が好き', topic + 'が大好き', topic + 'が趣味',
          '最近、' + topic + 'にハマってる', '最近,' + topic + 'にハマってる', '最近' + topic + 'にハマってる',
          topic + 'にハマってる', topic + 'にハマっています'].includes(text)) {
          changes.push({ topic, liked: true });
        }
        if ([topic + 'はもう好きじゃない', topic + 'は好きじゃなくなった', topic + 'は苦手', topic + 'は趣味じゃない',
          topic + 'のことは忘れて', topic + 'の好みは忘れて'].includes(text)) {
          changes.push({ topic, liked: false });
        }
      }
    }
    return changes;
  }

  function applyPreferences(changes, saved, temporary, canSave) {
    const updated = { ...saved };
    const overrides = { ...temporary };
    for (const change of changes) {
      if (change.topic) {
        if (!canSave) continue;
        const interests = updated.interests.filter(topic => topic !== change.topic);
        updated.interests = change.liked ? [...interests, change.topic].slice(-12) : interests;
      } else if (change.temporary || !canSave) {
        overrides[change.field] = change.value;
      } else {
        updated[change.field] = change.value;
        delete overrides[change.field];
      }
    }
    return { saved: updated, temporary: overrides };
  }

  function chatMemoryCommand(message) {
    const text = message.normalize('NFKC').replace(/[。!！]+$/, '').trim()
      .replace(/(?:ください|ほしい|ね)$/, '').replace(/(?:お願い(?:します)?)$/, '').trim();
    if (/^(?:返し方の)?好みを(?:全部|すべて)?(?:忘れて|消して)$/.test(text)) return { action: 'forgetPreferences' };
    if (/^続きのメモを(?:全部|すべて)(?:消して|忘れて)$/.test(text)) return { action: 'forgetNotes' };
    if (/^続きのメモ(?:を|の一覧を)(?:見せて|教えて)$/.test(text)) return { action: 'list' };
    if (/^(?:この話(?:の続きを|を|は|[、, ]*)?)?(?:次回?も(?:続けたい|話したい)|(?:次回?のために)?(?:メモして|覚えておいて|残して(?:おいて)?))$/.test(text) &&
        /^(?:この話|次)/.test(text)) return { action: 'save' };
    if (/^(?:前|前回|この前)の(?:話|相談)(?:の続き(?:を話したい)?|を続けたい)$/.test(text)) return { action: 'recall', topic: '前', explicit: true };
    const recall = text.match(/^(.{1,45})の続き(?:を(?:話したい|しよう|お願い)|から(?:話したい|続けたい))?$/);
    if (recall) return { action: 'recall', topic: recall[1].replace(/の話$/, ''), explicit: /の話$|^(?:この前|前|前回|\d+番)$/.test(recall[1]) };
    return {};
  }

  function relevantPreferences(preferences, message) {
    const text = message.normalize('NFKC');
    const interests = preferences.interests.filter(topic =>
      /趣味|好きなこと/.test(text) || text.includes(topic)
    ).slice(-2);
    return {
      length: preferences.length || undefined, tone: preferences.tone || undefined,
      approach: preferences.approach || undefined, interests,
    };
  }

  function olderConversationDetails(message, turns) {
    const older = turns.slice(0, -3);
    if (older.length <= 3) return older.map(turn => turn.user.slice(0, 180));
    const grams = text => {
      const chars = [...text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')];
      return new Set(chars.slice(1).map((char, i) => chars[i] + char));
    };
    const terms = grams(message);
    return older.map((turn, index) => ({
      index, text: turn.user.slice(0, 180),
      score: [...grams(turn.user)].filter(term => terms.has(term)).length,
    })).sort((a, b) => b.score - a.score || b.index - a.index).slice(0, 3)
      .sort((a, b) => a.index - b.index).map(turn => turn.text);
  }

  function draftOptions(answer) {
    const end = /(?:^|\r?\n)[ \t]*【文案終了】[ \t]*(?=\r?\n|$)/u.exec(answer);
    const content = end ? answer.slice(0, end.index) : answer;
    const markers = [...content.matchAll(/(?:^|\r?\n)[ \t]*【文案([1-3１-３])?】[ \t]*(?:\r?\n)?/gu)];
    if (!markers.length || markers.length > 3) return;
    if (markers.length > 1 && markers.some((marker, i) => marker[1]?.normalize('NFKC') !== String(i + 1))) return;
    const options = markers.map((marker, i) => content.slice(marker.index + marker[0].length, markers[i + 1]?.index).trim());
    if (options.some(option => !option)) return;
    // A missing closing marker can leave an unrelated paragraph in the last choice.
    if (!end && markers.length > 1 && /\r?\n\s*\r?\n/u.test(options.at(-1))) return;
    return { intro: content.slice(0, markers[0].index).trim(), options };
  }

  async function readChatStream(response, onEvent) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) throw new Error('Incomplete chat reply');
        buffer += decoder.decode(value, { stream: true });
        if (buffer.length > 65536) throw new Error('Chat event too large');
        let end;
        while ((end = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 1);
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.type === 'done') return event.data;
          if (event.type === 'error') return { status: event.status };
          onEvent(event);
        }
      }
    } finally {
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  function setupScreenshot(panel, status, canChoose, onChange) {
    const select = panel.querySelector('[data-ai-image]');
    const picker = panel.querySelector('[data-ai-image-file]');
    const preview = panel.querySelector('[data-ai-image-preview]');
    const thumb = preview.querySelector('img');
    const remove = preview.querySelector('button');
    const input = panel.querySelector('textarea');
    const dialog = panel.querySelector('.km-ai-crop');
    const canvas = dialog.querySelector('canvas');
    const [left, right, top, bottom] = dialog.querySelectorAll('input');
    let original, attachment, version = 0;

    function crop() {
      const x = Number(left.value) / 100;
      const y = Number(top.value) / 100;
      return [x, y, Number(right.value) / 100 - x, Number(bottom.value) / 100 - y];
    }

    function draw() {
      const ctx = canvas.getContext('2d');
      const [x, y, w, h] = crop();
      ctx.drawImage(original, 0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const area = [x, y, w, h];
      const source = area.map((part, i) => part * (i % 2 ? original.naturalHeight : original.naturalWidth));
      const box = area.map((part, i) => part * (i % 2 ? canvas.height : canvas.width));
      ctx.drawImage(original, ...source, ...box);
    }

    function clear() {
      version++;
      original = attachment = undefined;
      if (dialog.open) dialog.close();
      picker.value = '';
      thumb.removeAttribute('src');
      preview.hidden = true;
      input.required = true;
      input.placeholder = 'メッセージを入力';
      onChange();
    }

    select.addEventListener('click', () => { if (canChoose()) picker.click(); });
    remove.addEventListener('click', clear);
    dialog.addEventListener('close', () => { original = undefined; });
    dialog.querySelector('[data-ai-crop-close]').addEventListener('click', () => dialog.close());
    picker.addEventListener('change', async () => {
      const file = picker.files?.[0];
      picker.value = '';
      if (!file || !canChoose()) return;
      if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 12000000) {
        status.textContent = '12MB以内のPNG、JPEG、WebPのスクショを選んでください。';
        return;
      }
      const chosen = ++version;
      const url = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (chosen !== version || !canChoose()) return;
        if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 25000000) throw new Error();
        original = image;
        const scale = Math.min(1, 420 / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        left.value = top.value = '0';
        right.value = bottom.value = '100';
        draw();
        dialog.showModal();
      } catch {
        if (chosen === version) status.textContent = 'スクショを開けませんでした。別の画像でお試しください。';
      } finally {
        URL.revokeObjectURL(url);
      }
    });
    for (const [start, end] of [[left, right], [top, bottom]]) {
      start.addEventListener('input', () => {
        start.value = String(Math.min(Number(start.value), Number(end.value) - 2));
        draw();
      });
      end.addEventListener('input', () => {
        end.value = String(Math.max(Number(end.value), Number(start.value) + 2));
        draw();
      });
    }
    dialog.querySelector('[data-ai-crop-apply]').addEventListener('click', () => {
      if (!original || !canChoose()) return;
      const box = crop().map((part, i) => part * (i % 2 ? original.naturalHeight : original.naturalWidth));
      const output = document.createElement('canvas');
      const scale = Math.min(1, 1600 / Math.max(box[2], box[3]));
      output.width = Math.max(1, Math.round(box[2] * scale));
      output.height = Math.max(1, Math.round(box[3] * scale));
      const ctx = output.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, output.width, output.height);
      ctx.drawImage(original, ...box, 0, 0, output.width, output.height);
      let data = output.toDataURL('image/jpeg', 0.86);
      if (data.length > 750000) data = output.toDataURL('image/jpeg', 0.64);
      if (data.length > 750000 || !data.startsWith('data:image/jpeg;base64,')) {
        status.textContent = '送信範囲が大きすぎます。範囲を狭めてください。';
        dialog.close();
        return;
      }
      attachment = data;
      thumb.src = data;
      preview.hidden = false;
      input.required = false;
      input.placeholder = '画面について聞きたいこと（任意）';
      onChange();
      status.textContent = '';
      dialog.close();
    });
    return {
      image: () => attachment,
      clear,
      busy(value) { select.disabled = remove.disabled = value; },
    };
  }

  const settingsLinks = {
    push: '通知設定を開く',
    dm: 'DMの受信設定を開く',
    email: 'メール通知の設定を開く',
    profile: 'プロフィール編集を開く',
  };

  function settingsIntent(message) {
    const text = message.normalize('NFKC').trim()
      .replace(/[？?！!。\s]+$/u, '')
      .replace(/[。\s]+(?:どこを見たらいい|どうしたらいい|どうすればいい|設定を教えて|確認して)$/u, '')
      .replace(/^(?:スマホ|iPhone|Android|パソコン|この端末)(?:の|で)/iu, '');
    if (/^(?:(?:キメ友の?)?(?:プッシュ)?通知(?:が|は)?(?:来ない|こない|届かない|出ない|鳴らない|を?(?:オン|オフ|設定)(?:にする|にしたい|するには|したい)?)|(?:プッシュ)?通知設定(?:を開(?:く|いて)|はどこ|の場所を教えて)?)(?:んだけど|んですが|のですが)?$/u.test(text)) return 'push';
    if (/^(?:DM|個人チャット)(?:を受け取る相手を変えたい|の(?:受信|受け取り)設定(?:を開(?:く|いて)|はどこ|を変えたい)?|を受け取る相手はどこで変える)$/iu.test(text)) return 'dm';
  }

  async function settingsAnswer(kind) {
    if (kind === 'dm') return '「安心の設定」で、誰から個人チャット（DM）を受け取るか選べます。設定を開いて確認してみてください。';
    const permission = window.Notification?.permission;
    if (permission === 'denied') return 'このブラウザーでは通知が許可されていません。通知設定を開くと、端末ごとの確認手順が見られます。';
    if (!window.Notification || !window.navigator?.serviceWorker || !window.PushManager) {
      return 'この画面ではプッシュ通知の状態を確認できません。通知設定から、この端末での使い方を確認できます。';
    }
    if (permission !== 'granted') return 'このブラウザーではまだ通知が許可されていません。通知設定からオンにできます。';
    let timer;
    try {
      const registered = await Promise.race([
        window.navigator.serviceWorker.getRegistration().then(async reg => !!(await reg?.pushManager.getSubscription())),
        new Promise(resolve => { timer = setTimeout(resolve, 1000); }),
      ]);
      if (registered === true) return 'このブラウザーでは通知の許可と登録があります。届かない種類があるときは、通知設定の「通知する内容を選ぶ」を確認してください。';
      if (registered === false) return '通知の許可はありますが、このブラウザーで登録を確認できませんでした。通知設定からオンにできるか確認してください。';
    } catch {} finally { clearTimeout(timer); }
    return 'このブラウザーの通知登録を確認できませんでした。通知設定から状態を確認してください。';
  }

  function setupPersonalChat(panel, historyButton) {
    const form = panel.querySelector('form');
    const input = panel.querySelector('textarea');
    const send = form.querySelector('button[type="submit"]');
    const stop = form.querySelector('[data-chat-stop]');
    const savedResults = panel.querySelector('[data-saved-post-results]');
    let savedRequest;
    if (window.kmSavedPosts) {
      window.kmShowSavedPosts = () => {
        window.kmOpenAiFromTimeline?.();
        void showSavedPosts('');
      };
    }
    async function showSavedPosts(query) {
      const { client, user } = session();
      if (!user || !client) return;
      const request = savedRequest = {};
      const active = () => savedRequest === request && session().user?.id === user.id;
      savedResults.hidden = false;
      savedResults.textContent = '保存した投稿を確認しています…';
      try {
        const matches = await window.kmSavedPosts.find(client, user.id, query);
        if (!active()) return;
        savedResults.replaceChildren();
        if (!matches.length) savedResults.textContent = '今読める保存済みの投稿に、該当するものがありませんでした。';
        if (!query && matches.length === 30) {
          const help = document.createElement('p');
          help.textContent = '最近保存した30件です。前の投稿は「前に保存した、散歩の投稿を探して」のように探せます。';
          savedResults.append(help);
        }
        for (const post of matches) {
          const row = document.createElement('p');
          const link = document.createElement('a');
          link.href = './?post=' + encodeURIComponent(post.id);
          link.textContent = post.body.replace(/\s+/g, ' ').trim().slice(0, 110) || '投稿を開く';
          const remove = document.createElement('button');
          remove.className = 'ghost';
          remove.type = 'button';
          remove.textContent = '保存を外す';
          remove.addEventListener('click', async () => {
            if (!active()) return;
            remove.disabled = true;
            try {
              await window.kmSavedPosts.remove(client, user.id, post.id);
              if (active()) void showSavedPosts(query);
            } catch {
              remove.disabled = false;
              if (active()) status.textContent = '保存を外せませんでした。';
            }
          });
          row.append(link, ' ', remove);
          savedResults.append(row);
        }
      } catch {
        if (active()) savedResults.textContent = '保存した投稿を読み込めませんでした。';
      }
    }
    const policy = panel.querySelector('[data-history-policy]');
    const welcome = panel.querySelector('[data-chat-welcome]');
    const example = welcome.querySelector('[data-chat-example]');
    const continuationHint = panel.querySelector('[data-continuation-hint]');
    const examples = ['好きな人にどう話しかけたらいい？', '今日はちょっと疲れた。話を聞いて', '自分らしい自己紹介を考えて', '友達への返信を一緒に考えて', '今の気持ちを整理したい', '今日あったことを短い投稿にしたい', 'ちょっと寂しいから話したい'];
    const transcript = panel.querySelector('ol');
    const status = panel.querySelector('[role="status"]');
    const historyDialog = panel.querySelector('.km-ai-conversations');
    const historyPolicy = historyDialog.querySelector('[data-chat-history-policy]');
    const historyStatus = historyDialog.querySelector('[data-chat-history-status]');
    const historySaved = historyDialog.querySelector('[data-chat-history-saved]');
    const historySearch = historyDialog.querySelector('input[type="search"]');
    const historyList = historyDialog.querySelector('[data-chat-list]');
    const newChat = historyDialog.querySelector('[data-new-chat]');
    const recovery = panel.querySelector('[data-chat-recovery]');
    const practiceEnd = panel.querySelector('[data-practice-end]');
    let practice;
    let liveTurns = [];
    let topicBoundary = false;
    practiceEnd.addEventListener('click', () => {
      if (!practice || pending) return;
      const draft = input.value;
      input.value = '練習を終える';
      form.requestSubmit();
      if (draft.trim()) input.value = draft;
    });
    const voice = window.kmAiVoice?.attach(form, input, status, session, available, KIMETOMO_AI_CHAT_URL);
    const feedback = panel.querySelector('[data-chat-feedback]');
    const feedbackForm = feedback.querySelector('form');
    const feedbackInput = feedbackForm.querySelector('textarea');
    const feedbackSend = feedbackForm.querySelector('button');
    const feedbackStatus = feedback.querySelector('[data-chat-suggestion-status]');
    const rating = feedback.querySelector('[data-chat-rating]');
    const ratingStatus = rating.querySelector('[role="status"]');
    const ratingButtons = [...rating.querySelectorAll('button')];
    const limit = 20;
    const noteLimit = 5;
    const conversationLimit = 10;
    const prefix = 'km-personal-ai-v1:';
    let mode;
    let account;
    let key;
    let chatKey;
    let storedRaw = null;
    let unsaved = false;
    let history = [];
    let temporaryPreferences = {};
    let pending;
    let reporting;
    let ratingVote;
    let draftSetting;
    let settingSave;
    const attachment = setupScreenshot(panel, status, () => !!key && !pending && available(), updateExample);
    function updateExample() {
      example.hidden = !!draftTarget;
      example.disabled = !available() || !!input.value.trim() || !!attachment.image() || !!pending || !!settingSave;
    }
    example.addEventListener('click', () => {
      updateExample();
      if (example.disabled || example.hidden) return;
      input.value = example.dataset.prompt;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    });
    input.addEventListener('input', updateExample);

    function validChatKey(candidate) {
      return !!key && (candidate === key || (typeof candidate === 'string' && candidate.startsWith(key + ':chat:')));
    }

    function readChat(id) {
      const raw = localStorage.getItem(id);
      let saved;
      try {
        saved = JSON.parse(raw);
      } catch {}
      const turns = Array.isArray(saved?.turns)
        ? saved.turns.filter(turn => !turn?.local && typeof turn?.user === 'string' && typeof turn?.assistant === 'string').slice(-limit)
        : [];
      const title = typeof saved?.title === 'string' && saved.title ? saved.title : chatTitle(turns);
      return { id, raw, turns, title, updatedAt: Number(saved?.updatedAt) || 0 };
    }

    function chatTitle(turns) {
      const title = turns[0]?.user.replace(/\s+/g, ' ').trim();
      return title ? title.slice(0, 42) : '新しい会話';
    }

    function read() {
      try {
        const stored = readChat(chatKey);
        storedRaw = stored.raw;
        unsaved = false;
        return stored.turns;
      } catch {
        storedRaw = null;
        return [];
      }
    }

    function lastChat() {
      try {
        const active = localStorage.getItem(key + ':active');
        if (validChatKey(active) && localStorage.getItem(active) !== null) return active;
      } catch {}
      return key;
    }

    function savedChats() {
      const ids = [key];
      for (let i = 0; i < localStorage.length; i++) {
        const id = localStorage.key(i);
        if (id !== key && validChatKey(id)) ids.push(id);
      }
      return ids.map(readChat).filter(chat => chat.raw !== null)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    }

    function rememberActiveChat() {
      if (chatKey === key) localStorage.removeItem(key + ':active');
      else localStorage.setItem(key + ':active', chatKey);
    }

    function showChat(id) {
      if (!validChatKey(id)) return;
      resetConversation();
      chatKey = id;
      history = mode === 'save' ? read() : [];
      if (mode === 'save') {
        try {
          rememberActiveChat();
        } catch {
          status.textContent = '次に開く会話をこの端末に保存できませんでした。';
        }
      }
      render();
      transcript.scrollTop = transcript.scrollHeight;
    }

    function canSwitchChat() {
      if (!key || pending || settingSave) return false;
      if (mode === 'save' && unsaved && !confirm('今の会話を端末に保存できていません。切り替えると保存できなかった内容が消えます。切り替えますか？')) return false;
      if (input.value.trim() || attachment.image() || practice || voice?.busy()) {
        return confirm('書きかけのメッセージやスクショ、練習中の内容は切り替えると消えます。会話を切り替えますか？');
      }
      return true;
    }

    function renderChatList() {
      historySaved.hidden = mode !== 'save' || !available() || session().user?.id !== account;
      historyList.replaceChildren();
      historyPolicy.textContent = mode === 'save'
        ? 'このブラウザーに最大10件の会話を残せます。会話ごとに最近20往復を保存します。'
        : 'この設定では会話の履歴はページを閉じると消えます。';
      newChat.disabled = false;
      if (historySaved.hidden || !key) return;
      let chats;
      try {
        chats = savedChats();
      } catch {
        historyStatus.textContent = 'この端末の会話履歴を読み込めませんでした。';
        newChat.disabled = true;
        return;
      }
      const query = historySearch.value.trim().normalize('NFKC').toLowerCase();
      for (const chat of chats) {
        if (query && ![chat.title, ...chat.turns.flatMap(turn => [turn.user, turn.assistant])]
          .some(text => text.normalize('NFKC').toLowerCase().includes(query))) continue;
        const row = document.createElement('li');
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'ghost km-ai-chat-open';
        open.textContent = chat.title;
        if (chat.id === chatKey) open.setAttribute('aria-current', 'true');
        const meta = document.createElement('span');
        meta.className = 'small';
        const date = chat.updatedAt ? new Date(chat.updatedAt).toLocaleDateString('ja-JP') : '';
        meta.textContent = [chat.id === chatKey ? '今の会話' : '', date, chat.turns.length + '往復'].filter(Boolean).join(' · ');
        open.append(meta);
        open.addEventListener('click', () => {
          if (!available() || session().user?.id !== account || !validChatKey(chat.id) || pending || settingSave) return;
          if (chat.id === chatKey) { historyDialog.close(); return; }
          if (!canSwitchChat()) return;
          try {
            if (readChat(chat.id).raw === null) {
              renderChatList();
              historyStatus.textContent = 'この会話は削除されています。';
              return;
            }
            showChat(chat.id);
          } catch {
            historyStatus.textContent = 'この会話を開けませんでした。';
          }
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'ghost km-ai-chat-delete';
        remove.textContent = '削除';
        remove.setAttribute('aria-label', chat.title + ' の会話を削除');
        remove.addEventListener('click', () => {
          if (!available() || session().user?.id !== account || !validChatKey(chat.id) || mode !== 'save' || pending || settingSave) return;
          if (chat.id === chatKey && !canSwitchChat()) return;
          if (!confirm('この会話の履歴をこの端末から削除しますか？')) return;
          try {
            localStorage.removeItem(chat.id);
            if (chat.id === chatKey) {
              showChat(savedChats()[0]?.id || key);
            } else {
              renderChatList();
              historyStatus.textContent = '会話を削除しました。';
            }
          } catch {
            historyStatus.textContent = '会話を削除できませんでした。';
          }
        });
        row.append(open, remove);
        historyList.append(row);
      }
      if (!historyList.children.length) {
        const empty = document.createElement('li');
        empty.className = 'small km-ai-chat-empty';
        empty.textContent = query ? '一致する会話がありません。' : 'まだ会話の履歴がありません。';
        historyList.append(empty);
      }
    }

    historyButton.addEventListener('click', () => {
      syncAccount();
      if (!key || pending || settingSave) return;
      historySearch.value = '';
      historyStatus.textContent = '';
      renderChatList();
      historyDialog.showModal();
    });
    historyDialog.querySelector('[data-chat-history-close]').addEventListener('click', () => historyDialog.close());
    historySearch.addEventListener('input', renderChatList);
    newChat.addEventListener('click', () => {
      if (!available() || session().user?.id !== account || !canSwitchChat()) return;
      if (mode !== 'save') {
        if (history.length && !confirm('今の会話を消して、新しい会話を始めますか？')) return;
        showChat(key);
        return;
      }
      try {
        if (!history.some(turn => !turn.local)) {
          showChat(chatKey);
          return;
        }
        if (savedChats().length >= conversationLimit) {
          historyStatus.textContent = '会話が10件あります。不要な会話を削除してから始めてください。';
          return;
        }
        const id = key + ':chat:' + crypto.randomUUID();
        localStorage.setItem(id, JSON.stringify({ turns: [], updatedAt: Date.now() }));
        if (savedChats().length > conversationLimit) {
          localStorage.removeItem(id);
          historyStatus.textContent = '会話が10件あります。不要な会話を削除してから始めてください。';
          return;
        }
        showChat(id);
      } catch {
        historyStatus.textContent = '新しい会話を保存できませんでした。';
      }
    });

    function readPreferences() {
      try {
        const saved = JSON.parse(localStorage.getItem(key + ':preferences'));
        return {
          interests: Array.isArray(saved?.interests) ? saved.interests.filter(topic => hobbyNames.includes(topic)).slice(-12) : [],
          length: ['short', 'detailed'].includes(saved?.length) ? saved.length : undefined,
          tone: ['polite', 'casual'].includes(saved?.tone) ? saved.tone : undefined,
          approach: ['listen', 'advice'].includes(saved?.approach) ? saved.approach : undefined,
        };
      } catch {
        return { interests: [] };
      }
    }

    function updatePreferences(changes, commit) {
      const canSave = mode === 'save';
      const previous = canSave ? readPreferences() : { interests: [] };
      const updated = applyPreferences(changes, previous, temporaryPreferences, canSave);
      if (commit) {
        temporaryPreferences = updated.temporary;
        if (canSave && JSON.stringify(previous) !== JSON.stringify(updated.saved)) {
          try {
            localStorage.setItem(key + ':preferences', JSON.stringify(updated.saved));
          } catch {
            status.textContent = 'このブラウザーに好みを保存できませんでした。';
            temporaryPreferences = applyPreferences(changes, previous, temporaryPreferences, false).temporary;
          }
        }
      }
      return { ...updated.saved, ...updated.temporary };
    }

    function readNotes() {
      try {
        const notes = JSON.parse(localStorage.getItem(key + ':continuations'));
        return Array.isArray(notes) ? notes.filter(note => typeof note === 'string' && note.length && note.length <= 120).slice(0, noteLimit) : [];
      } catch {
        return [];
      }
    }

    function findNote(notes, topic) {
      if (/^(?:前|前回|この前)$/.test(topic)) return notes[0];
      const index = topic.match(/^(\d+)番$/);
      if (index) return notes[Number(index[1]) - 1];
      const matches = notes.filter(note => note.toLowerCase().includes(topic.toLowerCase()));
      if (matches.length > 1) return null;
      return matches[0];
    }

    function savedNote(note) {
      if (mode !== 'save') return 'このブラウザーでは続きのメモを保存できなかったよ。';
      if (typeof note !== 'string' || !note || note.length > 120) {
        return '続きのメモにできる話題が見つからなかったよ。少し話してから、もう一度頼んでね。';
      }
      try {
        const notes = [note, ...readNotes().filter(item => item !== note)].slice(0, noteLimit);
        localStorage.setItem(key + ':continuations', JSON.stringify(notes));
        return 'このブラウザーに続きのメモを残したよ。次に「前の話の続き」と話しかけてね。\n' + note;
      } catch {
        return 'このブラウザーでは続きのメモを保存できなかったよ。';
      }
    }

    function save(additions = []) {
      try {
        const latest = readChat(chatKey);
        if (latest.raw !== storedRaw) {
          if (latest.raw === null && storedRaw !== null) {
            const draft = input.value;
            showChat(key);
            input.value = draft;
            status.textContent = 'この会話は別の画面で削除されました。必要なら新しい会話で送り直してください。';
            return false;
          }
          // Another tab may have replied to this same conversation while this request was running.
          history = [...latest.turns, ...additions].slice(-limit);
          liveTurns = additions.slice(-9);
          topicBoundary = false;
        }
        const turns = history.filter(turn => !turn.local).slice(-limit);
        const title = latest.turns.length ? latest.title : chatTitle(turns);
        const raw = JSON.stringify({ turns, title, updatedAt: Date.now() });
        localStorage.setItem(chatKey, raw);
        storedRaw = raw;
        unsaved = false;
      } catch {
        unsaved = true;
        status.textContent = 'この端末に履歴を保存できませんでした。';
      }
      return true;
    }

    function syncPolicy() {
      const lite = window.kmLite;
      const next = lite?.ready ? (lite.on ? 'lite' : 'save') : 'pending';
      if (next === mode) return;
      const previous = mode;
      mode = next;
      if (previous === 'save' && mode !== 'save') {
        history = [];
        chatKey = key;
        storedRaw = null;
        resetConversation();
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
        chatKey = lastChat();
        history = [...read(), ...recent].slice(-limit);
        if (recent.length) {
          save(recent.filter(turn => !turn.local));
          updatePreferences(recent.filter(turn => !turn.local).flatMap(turn => preferenceChanges(turn.user)).filter(change => !change.once), true);
        }
        render();
      }
      policy.textContent = {
        pending: 'このブラウザーに履歴を残せるか確認しています。',
        lite: '軽量設定がオンの間は、ページを閉じると会話の履歴と好みが消えます。続きのメモは保存できません。',
        save: 'このブラウザーには、会話ごとに最近20往復まで（最大10件）と、あなたが話した趣味や返し方の好みがアカウントごとに残ります。上の「会話」から切り替えたり削除したりできます。',
      }[mode];
    }

    refreshDraft = target => {
      syncAccount();
      const prompt = target.kind === 'dm' ? 'DMの文案を作って。'
        : target.kind === 'profile' ? '自己紹介の文案を200文字以内で作って。' : '投稿の文案を作って。';
      const original = target.original.trim();
      input.value = original && prompt.length + original.length + 1 <= maxMessageLength ? prompt + '\n' + original : prompt;
      if (original && input.value === prompt) status.textContent = '相談したい文章の部分を入力欄に貼り付けてください。';
      render();
      input.focus();
    };
    function requestControls() {
      send.disabled = !!pending || !!settingSave;
      send.hidden = !!pending;
      stop.hidden = !pending;
      historyButton.disabled = !key || !!pending || !!settingSave;
      practiceEnd.disabled = !!pending;
      updateExample();
    }

    function cancelPending() {
      if (!pending) return;
      pending.controller.abort();
      pending = undefined;
      attachment.busy(false);
      render();
    }

    stop.addEventListener('click', () => {
      if (!pending || !available() || session().user?.id !== account) return;
      cancelPending();
      status.textContent = '返信を停止しました。必要なら入力内容を変えて、もう一度送れます。';
      input.focus();
    });

    clearDraft = () => {
      voice?.cancel();
      if (pending?.draftTarget) {
        cancelPending();
        input.value = '';
        status.textContent = '';
      }
      updateExample();
    };

    function draftActions(turn, draft) {
      const owner = account;
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'ghost';
      copy.textContent = '文案をコピー';
      copy.addEventListener('click', async () => {
        if (session().user?.id !== owner || !history.includes(turn)) return;
        try {
          await navigator.clipboard.writeText(draft);
          if (session().user?.id === owner) status.textContent = '文案をコピーしました。';
        } catch {
          if (session().user?.id === owner) status.textContent = '文案を選択してコピーしてください。';
        }
      });
      const actions = [copy];
      if (turn.draftTarget && turn.draftTarget === draftTarget) {
        const apply = document.createElement('button');
        apply.type = 'button';
        apply.className = 'ghost';
        apply.textContent = '入力欄に戻す';
        apply.addEventListener('click', () => {
          const target = turn.draftTarget;
          if (target !== draftTarget || session().user?.id !== target.owner || !target.valid() || !history.includes(turn)) {
            status.textContent = '元の入力欄を確認できません。必要なら文案をコピーしてください。';
            return;
          }
          if (target.input.value !== target.original || (target.input.maxLength >= 0 && draft.length > target.input.maxLength)) {
            status.textContent = '元の入力欄の内容や文字数を確認してください。文案はコピーできます。';
            return;
          }
          if (target.original.trim() && !confirm('入力欄の書きかけを、この文案に置き換えますか？')) return;
          target.input.value = draft;
          target.input.dispatchEvent(new Event('input', { bubbles: true }));
          target.close();
          window.kmEndAiDraft();
          target.input.focus();
        });
        actions.push(apply);
      }
      return actions;
    }

    function render() {
      practiceEnd.hidden = !practice;
      requestControls();
      welcome.hidden = history.length > 0 || !!pending?.message;
      example.dataset.prompt = examples[new Date().getDay()];
      example.textContent = '例「' + example.dataset.prompt + '」';
      example.setAttribute('aria-label', '例文を入力：' + example.dataset.prompt);
      const hasNotes = mode === 'save' && !!key && readNotes().length > 0;
      continuationHint.hidden = mode !== 'save' || !key || (!hasNotes && !history.some(turn => !turn.local));
      continuationHint.textContent = hasNotes
        ? '前の相談を続けるときは「前の相談の続き」、一覧を見るなら「続きのメモを見せて」と送ってね。'
        : '次も話したいことは「この話、次も続けたい」と送ると、続きのメモを残せるよ。';
      feedback.hidden = history.length === 0;
      rating.hidden = !ratingVote || history.at(-1) !== ratingVote.turn || !!pending?.message;
      ratingStatus.textContent = ratingVote?.status || '';
      for (const button of ratingButtons) button.disabled = !!(ratingVote?.sending || ratingVote?.done);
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
        const drafts = !turn.local && draftOptions(turn.assistant);
        const multiple = drafts && drafts.options.length > 1;
        if (multiple && !drafts.intro) reply.classList.add('km-ai-reply-label');
        reply.append(assistant, drafts ? (multiple ? drafts.intro : [drafts.intro, drafts.options[0]].filter(Boolean).join('\n\n')) : turn.assistant);
        row.append(message, reply);
        if (multiple) {
          const options = document.createElement('div');
          options.className = 'km-ai-draft-options';
          drafts.options.forEach((draft, index) => {
            const card = document.createElement('section');
            card.className = 'km-ai-draft-option';
            const heading = document.createElement('h3');
            heading.textContent = '文案 ' + (index + 1);
            const body = document.createElement('p');
            body.textContent = draft;
            const actions = document.createElement('div');
            actions.className = 'km-ai-draft-actions';
            actions.append(...draftActions(turn, draft));
            card.append(heading, body, actions);
            options.append(card);
          });
          row.append(options);
        } else if (drafts) {
          row.append(...draftActions(turn, drafts.options[0]));
        }
        if (turn.report && typeof window.kmReportPostFromChat === 'function') {
          const reportOwner = account;
          const fields = document.createElement('div');
          fields.className = 'km-ai-faq-controls';
          const select = document.createElement('input');
          select.type = 'url';
          select.maxLength = 500;
          select.placeholder = 'キメ友の投稿リンク';
          select.setAttribute('aria-label', '通報する投稿のリンク');
          select.value = turn.report.link || '';
          const review = document.createElement('button');
          review.type = 'button';
          review.textContent = '通報内容を入力';
          const result = document.createElement('p');
          result.setAttribute('role', 'status');
          review.onclick = async () => {
            if (review.disabled || !available() || session().user?.id !== reportOwner) return;
            review.disabled = true;
            result.textContent = '投稿を確認しています…';
            try {
              result.textContent = await window.kmReportPostFromChat(select.value, reportOwner);
            } catch {
              result.textContent = '投稿を確認できませんでした。少し待ってからもう一度お試しください。';
            } finally {
              review.disabled = false;
            }
          };
          fields.append(select, review, result);
          row.append(fields);
        }
        if (Object.hasOwn(settingsLinks, turn.setting)) {
          const link = document.createElement('a');
          link.className = 'km-ai-faq-action';
          link.href = './?tab=profile&aiHelp=' + turn.setting;
          link.textContent = settingsLinks[turn.setting];
          row.append(link);
          if (turn.setting === 'push') {
            const test = window.kmPushTestControl?.(session);
            if (test) row.append(test);
          }
        }
        if (draftSetting?.turn === turn) {
          const controls = document.createElement('div');
          controls.className = 'km-ai-faq-controls';
          const confirm = document.createElement('button');
          confirm.type = 'button';
          confirm.textContent = 'この変更を保存';
          const cancel = document.createElement('button');
          cancel.type = 'button';
          cancel.className = 'ghost';
          cancel.textContent = 'やめる';
          const drafted = draftSetting;
          confirm.addEventListener('click', () => { void saveSetting(drafted); });
          cancel.addEventListener('click', () => {
            if (draftSetting !== drafted) return;
            draftSetting = undefined;
            finishTurn('設定の変更をやめる', '変更は取り消しました。', { local: true });
          });
          controls.append(confirm, cancel);
          row.append(controls);
        }
        for (const action of turn.actions ?? []) {
          const link = document.createElement('a');
          link.className = 'km-ai-faq-action';
          link.href = action.href;
          link.textContent = action.label;
          row.append(link);
        }
        const sources = Array.isArray(turn.sources) ? turn.sources.slice(0, 3) : [];
        for (const source of sources) {
          if (typeof source?.title !== 'string' || typeof source.url !== 'string') continue;
          try {
            const url = new URL(source.url);
            if (url.protocol !== 'https:' || url.username || url.password) continue;
            const link = document.createElement('a');
            link.className = 'km-ai-news-card';
            link.href = url.href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = '出典：' + source.title.slice(0, 160) + '（' + url.hostname + '）';
            row.append(link);
          } catch {}
        }
        return row;
      }));
      if (pending?.message) {
        const row = document.createElement('li');
        const message = document.createElement('p');
        message.className = 'km-ai-user-message';
        message.textContent = pending.message;
        const reply = document.createElement('p');
        reply.className = 'km-ai-reply';
        const name = document.createElement('strong');
        name.textContent = 'キメ友AI';
        pending.reply = document.createTextNode(pending.partial || '');
        reply.append(name, pending.reply);
        row.append(message, reply);
        transcript.append(row);
      }
    }

    function resetConversation() {
      practice = undefined;
      liveTurns = [];
      topicBoundary = false;
      draftTarget = undefined;
      unsaved = false;
      temporaryPreferences = {};
      savedRequest = undefined;
      savedResults.hidden = true;
      savedResults.replaceChildren();
      voice?.cancel();
      pending?.controller.abort();
      pending = undefined;
      draftSetting = settingSave = undefined;
      attachment.clear();
      attachment.busy(false);
      reporting = undefined;
      ratingVote = undefined;
      feedbackInput.value = '';
      feedbackStatus.textContent = '';
      feedbackSend.disabled = false;
      feedbackInput.readOnly = false;
      feedback.open = false;
      if (historyDialog.open) historyDialog.close();
      historyList.replaceChildren();
      historySearch.value = '';
      historyStatus.textContent = '';
      send.textContent = '送信';
      recovery.hidden = true;
      input.value = '';
      status.textContent = '';
    }

    function syncAccount() {
      syncPolicy();
      const id = available() ? session().user?.id : undefined;
      if (id === account) return;
      account = id;
      key = id ? prefix + id : undefined;
      chatKey = key && mode === 'save' ? lastChat() : key;
      storedRaw = null;
      resetConversation();
      history = key && mode === 'save' ? read() : [];
      if (key && mode === 'save' && window.kmAiEngagement) {
        try {
          if (savedChats().some(chat => chat.turns.length > 0)) window.kmAiEngagement.dismissIntro?.();
        } catch {}
      }
      render();
    }

    window.addEventListener('km-lite-result', syncAccount);
    window.addEventListener('storage', event => {
      if (!available() || session().user?.id !== account) {
        syncAccount();
        return;
      }
      if (mode !== 'save' || !key) return;
      if (event.key === chatKey || event.key === null) {
        try {
          const updated = readChat(chatKey);
          if (updated.raw !== storedRaw && updated.raw === null) {
            const draft = input.value;
            showChat(key);
            input.value = draft;
            status.textContent = 'この会話は別の画面で削除されました。';
          } else if (updated.raw !== storedRaw && !pending && !settingSave) {
            history = read();
            liveTurns = [];
            topicBoundary = false;
            ratingVote = undefined;
            render();
          }
        } catch {}
      }
      if (event.key === key + ':continuations') render();
      if (historyDialog.open && (validChatKey(event.key) || event.key === null)) renderChatList();
    });

    for (const button of ratingButtons) button.addEventListener('click', async () => {
      syncAccount();
      const { client, user } = session();
      const vote = ratingVote;
      if (!client || !vote || rating.hidden || vote.sending || vote.done) return;
      const active = () => ratingVote === vote && available() && session().user?.id === user.id;
      vote.sending = true;
      vote.status = '送信中…';
      render();
      try {
        const { data, error } = await client.auth.getSession();
        if (!active()) return;
        const token = data?.session?.access_token;
        if (error || !token || (data.session.user?.id && data.session.user.id !== user.id)) throw new Error('Session changed');
        const response = await fetch(KIMETOMO_AI_CHAT_URL + '/feedback', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticket: vote.ticket, helpful: button.dataset.helpful === 'yes' }),
        });
        if (!active()) return;
        if (response.status === 400) {
          vote.done = true;
          vote.status = 'この回答の評価は受け付けを終了しました。';
        } else {
          if (!response.ok) throw new Error('Could not send rating');
          vote.done = true;
          vote.status = '評価を受け付けました。';
        }
      } catch {
        vote.status = '評価を送れませんでした。もう一度お試しください。';
      } finally {
        vote.sending = false;
        if (active()) render();
      }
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

    function finishTurn(message, answer, { sources, setting, proposal, report, actions, feedbackTicket, local = false } = {}) {
      if (pending) pending.message = '';
      const turn = { user: message, assistant: answer, ...(setting ? { setting } : {}), ...(Array.isArray(sources) ? { sources: sources.slice(0, 3) } : {}), ...(local ? { local } : {}) };
      if (!local && topicBoundary && !liveTurns.length) turn.contextStart = true;
      const sameKind = history.filter(item => !!item.local === local);
      const oldest = sameKind.length >= (local ? noteLimit : limit) ? sameKind[0] : undefined;
      if (!local && pending?.draftTarget === draftTarget && draftTarget) {
        Object.defineProperty(turn, 'draftTarget', { value: draftTarget });
      }
      if (report) turn.report = report;
      if (actions) turn.actions = actions;
      if (!local) liveTurns = [...liveTurns, turn].slice(-9);
      history = [...history.filter(item => item !== oldest), turn];
      ratingVote = !local && typeof feedbackTicket === 'string' ? { turn, ticket: feedbackTicket } : undefined;
      if (proposal) draftSetting = { proposal, turn, account, expires: Date.now() + 120000 };
      status.textContent = '';
      if (mode === 'save' && !local && !save([turn])) return;
      if (input.value.trim() === message) input.value = '';
      render();
      transcript.scrollTop = transcript.scrollHeight;
    }

    async function saveSetting(draft) {
      syncAccount();
      if (draftSetting !== draft || settingSave || pending || draft.account !== account || !available()) return;
      draftSetting = undefined;
      if (draft.expires < Date.now()) {
        finishTurn('設定を保存', '確認の時間が過ぎました。変更したい内容をもう一度入力してください。', { local: true });
        return;
      }
      settingSave = draft;
      send.disabled = true;
      attachment.busy(true);
      render();
      status.textContent = '設定を保存しています…';
      let saved = false;
      try {
        saved = (await window.kmAiSettings.apply(draft.account, draft.proposal)) === true;
      } catch {}
      if (settingSave !== draft || session().user?.id !== draft.account || !available()) return;
      settingSave = undefined;
      send.disabled = false;
      attachment.busy(false);
      const result = saved ? '保存しました。' + draft.proposal.summary
        : '変更できませんでした。設定画面で現在の状態を確認してください。';
      finishTurn('設定を保存', result, { setting: saved ? undefined : draft.proposal.setting, local: true });
    }

    function removeChatData(command) {
      if (command.action === 'forgetPreferences') temporaryPreferences = {};
      try {
        const suffix = command.action === 'forgetPreferences' ? ':preferences' : ':continuations';
        localStorage.removeItem(key + suffix);
        if (command.action === 'forgetNotes') history = history.filter(turn => !turn.local);
        return command.action === 'forgetPreferences' ? '覚えていた好みを消したよ。' : '続きのメモを消したよ。';
      } catch {
        return 'このブラウザーの保存内容を消せなかったよ。';
      }
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      syncAccount();
      const { client, user } = session();
      const image = attachment.image();
      const message = input.value.trim() || (image ? 'この画面で次に何をすればいい？' : '');
      if (!key || !client || pending || settingSave || !message || voice?.busy()) return;
      if (message.length > maxMessageLength) {
        status.textContent = 'メッセージは1,200文字以内で入力してください。';
        return;
      }
      window.kmAiEngagement?.recordMessage?.();
      const explicitTopicChange = /^(?:話(?:題)?を変|別の話)/u.test(message);
      if (!image && newTopic.test(message) && (!practice || explicitTopicChange)) {
        liveTurns = [];
        topicBoundary = true;
        practice = undefined;
        if (/^(?:話題を変えたい|別の話をしたい|話を変えたい)[。！!？?]*$/u.test(message)) {
          finishTurn(message, 'いいよ。何について話そうか？', { local: true });
          return;
        }
      }
      const practiceRequest = image ? undefined : practice
        ? { phase: endPractice.test(message) ? 'feedback' : 'reply', scenario: practice.scenario }
        : startPractice.test(message) ? { phase: 'start', scenario: message } : undefined;
      if (!practice && /^練習を(?:終える|やめる)[。！!？?]*$/u.test(message)) {
        finishTurn(message, '今は練習をしていません。「誘いを断る練習がしたい」のように話しかけてね。', { local: true });
        return;
      }
      const savedQuery = !image && !practiceRequest && window.kmSavedPosts?.query(message);
      if (typeof savedQuery === 'string') {
        input.value = '';
        updateExample();
        void showSavedPosts(savedQuery);
        return;
      }
      savedRequest = undefined;
      savedResults.hidden = true;
      savedResults.replaceChildren();
      if (draftSetting) {
        draftSetting = undefined;
        render();
      }
      if (!practiceRequest && (/通報(?:し(?:たい|て|ます)|する|の(?:方法|仕方|やり方)|を(?:送りたい|送って))|^通報[。！!]*$/u.test(message))) {
        const link = (message.match(/https?:\/\/[^\s「」<>]+/u)?.[0] || '').replace(/[。！!、]+$/u, '');
        attachment.clear();
        input.value = '';
        finishTurn('通報について', '投稿を通報する場合は、投稿のリンクを入力してください。DM、コメント、グループの発言、メンバーの通報は、対象のメニューにある「通報」から送れます。', {
          report: { link }, local: true,
        });
        return;
      }
      const settingRequest = !practiceRequest && window.kmAiSettings?.interpret(message);
      if (settingRequest && (!image || settingRequest.sensitive)) {
        if (settingRequest.sensitive) input.value = '';
        finishTurn(settingRequest.sensitive ? '本人確認が必要な設定について' : message, settingRequest.answer, {
          local: true, setting: settingRequest.change ? undefined : settingRequest.setting,
          proposal: settingRequest.change ? settingRequest : undefined,
        });
        return;
      }
      const command = image || practiceRequest ? {} : chatMemoryCommand(message);
      const notes = mode === 'save' && (command.action === 'recall' || command.action === 'list') ? readNotes() : [];
      const continuation = command.action === 'recall' ? findNote(notes, command.topic) : undefined;
      const ordinary = history.filter(turn => !turn.local);
      const lastBoundary = ordinary.findLastIndex(turn => turn.contextStart === true);
      const context = practiceRequest ? (practice?.turns ?? []) : topicBoundary ? liveTurns : ordinary.slice(Math.max(0, lastBoundary));
      const recent = context.slice(-3).map(({ user, assistant }) => ({ user, assistant }));
      const details = !practiceRequest && !image ? olderConversationDetails(message, liveTurns) : [];
      let localAnswer;
      if (command.action === 'forgetNotes' || command.action === 'forgetPreferences') {
        localAnswer = removeChatData(command);
      } else if (command.action === 'list') {
        localAnswer = notes.length ? notes.map((note, index) => (index + 1) + '番 ' + note).join('\n') : '続きのメモはまだないよ。';
      } else if (command.action === 'recall' && continuation === null) {
        localAnswer = 'その話のメモがいくつか見つかったよ。「続きのメモを見せて」で確認して、「1番の続き」のように選んでね。';
      } else if (command.action === 'recall' && command.explicit && !continuation) {
        localAnswer = 'その話のメモは見つからなかったよ。どんな話だったか教えてくれたら、そこから続けられるよ。';
      } else if (command.action === 'save' && (mode !== 'save' || !recent.length)) {
        localAnswer = mode === 'save' ? '先に話してから「この話、次も続けたい」と送ってね。' : 'このブラウザーでは続きのメモを保存できないよ。';
      }
      if (localAnswer) {
        finishTurn(message, localAnswer, { local: true });
        return;
      }

      const request = { controller: new AbortController(), message, partial: '', draftTarget };
      pending = request;
      const active = () => pending === request && available() && session().user?.id === user.id;
      send.disabled = true;
      attachment.busy(true);
      render();
      transcript.scrollTop = transcript.scrollHeight;
      send.textContent = '送信';
      recovery.hidden = true;
      status.textContent = '返信を待っています…';
      const changes = image || practiceRequest ? [] : preferenceChanges(message);
      const preferences = relevantPreferences(updatePreferences(changes, false), message);
      try {
        const memberIntent = !image && !practiceRequest && window.kmAiMember?.intent(message);
        if (memberIntent) {
          let result;
          try {
            result = await window.kmAiMember.answer(client, user.id, memberIntent);
          } catch {
            result = { answer: '現在の状態を確認できませんでした。少し待ってからお試しください。',
              ...(memberIntent.type === 'dmSetting' ? { setting: 'dm' } : {}) };
          }
          if (active()) finishTurn(message, result.answer, { ...result, local: true });
          return;
        }
        const setting = image || practiceRequest ? undefined : settingsIntent(message);
        if (setting) {
          const answer = await settingsAnswer(setting);
          if (active()) finishTurn(message, answer, { setting, local: true });
          return;
        }
        const { data: authData, error: authError } = await client.auth.getSession();
        if (!active()) return;
        if (authData?.session?.user?.id && authData.session.user.id !== user.id) {
          showSendFailure();
          return;
        }
        const accessToken = authData?.session?.access_token;
        if (authError || !accessToken) {
          showSendFailure();
          return;
        }
        const response = await fetch(KIMETOMO_AI_CHAT_URL + (image ? '/screenshot' : ''), {
          method: 'POST',
          signal: request.controller.signal,
          headers: {
            'Authorization': 'Bearer ' + accessToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(image ? { message, image } : {
            message, history: recent, preferences: practiceRequest ? undefined : preferences, continuation: continuation || undefined,
            conversationDetails: details.length ? details : undefined,
            practice: practiceRequest,
            draftOptions: true,
            saveContinuation: command.action === 'save' || undefined, stream: command.action !== 'save', rateable: true,
          }),
        });
        const data = response.headers.get('content-type')?.includes('application/x-ndjson')
          ? await readChatStream(response, event => {
            if (!active()) return;
            if (event.type === 'search') status.textContent = 'ガイドを確認しています…';
            if (event.type !== 'delta' || typeof event.text !== 'string') return;
            const nearEnd = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 64;
            request.partial = (request.partial + event.text).slice(0, 1200);
            request.reply.data = request.partial.replace(/(?:^|\n)[ \t]*【文案([1-3１-３])?】[ \t]*(?:\r?\n)?/gu,
              (_, index) => index ? '\n\n文案 ' + index + '\n' : '\n\n').replace(/(?:^|\n)[ \t]*【文案終了】.*$/su, '');
            status.textContent = '';
            if (nearEnd) transcript.scrollTop = transcript.scrollHeight;
          })
          : await response.json();
        if (!active()) return;
        if (response.status === 429 || data?.status === 'daily_limit') {
          status.textContent = '今日は利用上限に達したよ。日本時間の朝9時ごろにリセットされるので、その後また話しかけてね。';
          return;
        }
        syncPolicy();
        if (!active()) return;
        if (response.ok && command.action === 'save' && data?.status === 'continuation') {
          finishTurn(message, savedNote(data.note), { local: true });
          return;
        }
        if (!response.ok || command.action === 'save' || data?.status !== 'chatted' || typeof data.answer !== 'string') {
          showSendFailure();
          return;
        }
        if (image) attachment.clear();
        if (practiceRequest) {
          practice = practiceRequest.phase === 'feedback' ? undefined : {
            scenario: practiceRequest.scenario,
            turns: [...(practice?.turns ?? []), { user: message, assistant: data.answer }].slice(-3),
          };
          finishTurn(message, data.answer, { local: true });
          return;
        }
        finishTurn(message, data.answer, { sources: data.sources, feedbackTicket: data.feedbackTicket, local: !!image });
        if (active()) updatePreferences(changes.filter(change => !change.once), true);
      } catch {
        if (active()) showSendFailure();
      } finally {
        if (active()) {
          pending = undefined;
          attachment.busy(false);
          if (request.message) render();
          else requestControls();
          if (status.textContent === '返信を待っています…' || status.textContent === 'ガイドを確認しています…') status.textContent = '';
        }
      }
    });
    return () => {
      syncAccount();
      if (window.kmActiveTab && window.kmActiveTab !== 'ai' && !document.getElementById('km-dm-ai-dialog')?.open) voice?.cancel();
    };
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
