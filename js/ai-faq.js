(function () {
  const form = document.getElementById('km-ai-faq-form');
  if (!form) return;
  const input = document.getElementById('km-ai-faq-question');
  const send = document.getElementById('km-ai-faq-send');
  const log = document.getElementById('km-ai-faq-log');
  const status = document.getElementById('km-ai-faq-status');
  const guideSections = new Set(['install', 'timeline', 'group', 'dm', 'safety', 'profile', 'invite']);
  const followUp = {
    unclear: 'どの機能について知りたいですか？「画像付きで投稿するには？」のように、機能名を入れて聞いてください。',
    multiple: '質問を1つずつ送ってください。たとえば、まず「通知をオンにするには？」と聞いてみてください。',
    unrelated: 'このチャットでは、キメ友の使い方をご案内しています。投稿やDM、通知などについて質問できます。',
  };
  let request = 0;

  function addMessage(speaker, message, link) {
    const entry = document.createElement('p');
    const label = document.createElement('strong');
    label.textContent = speaker;
    entry.append(label, document.createElement('br'), document.createTextNode(message));
    if (link) {
      const a = document.createElement('a');
      a.href = link.href;
      a.textContent = link.label;
      entry.append(document.createElement('br'), a);
    }
    log.append(entry);
    log.scrollTop = log.scrollHeight;
  }

  window.addEventListener('km-nav-ready', () => {
    request++;
    input.value = '';
    send.disabled = false;
    status.textContent = '';
    log.replaceChildren();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const userId = window.current?.id;
    const question = input.value.trim();
    if (!userId || !window.client || send.disabled) return;
    if (!question) {
      status.textContent = '質問を入力してください。';
      input.focus();
      return;
    }
    const turn = ++request;
    const isCurrent = () => turn === request && window.current?.id === userId;
    while (log.childElementCount >= 16) {
      log.firstElementChild.remove();
      log.firstElementChild.remove();
    }
    addMessage('あなた', question);
    input.value = '';
    send.disabled = true;
    status.textContent = '回答を探しています…';

    try {
      const { data, error } = await window.client.functions.invoke('kimetomo-typesafe', {
        body: { mode: 'faq', message: question },
      });
      if (!isCurrent()) return;
      if (error) throw error;
      if (data?.status === 'answered' && typeof data.answer === 'string' && guideSections.has(data.guide)) {
        addMessage('キメ友AI', data.answer, { href: './guide.html#' + data.guide, label: '使い方ガイドで詳しく見る' });
      } else if (Object.hasOwn(followUp, data?.status)) {
        addMessage('キメ友AI', followUp[data.status]);
      } else if (data?.status === 'unmatched') {
        addMessage('キメ友AI', 'この質問に合う案内が見つかりませんでした。個別の相談は運営にお問い合わせください。', {
          href: './terms.html#contact', label: '運営に問い合わせる',
        });
      } else if (data?.status === 'rate_limited') {
        addMessage('キメ友AI', '質問が混み合っています。少し時間をおいて、もう一度お試しください。');
      } else {
        throw new Error('FAQ unavailable');
      }
    } catch {
      if (isCurrent()) {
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
