(function () {
  const form = document.getElementById('km-ai-faq-form');
  if (!form) return;
  const input = document.getElementById('km-ai-faq-question');
  const send = document.getElementById('km-ai-faq-send');
  const log = document.getElementById('km-ai-faq-log');
  const status = document.getElementById('km-ai-faq-status');
  const reset = document.getElementById('km-ai-faq-reset');
  const suggestions = document.getElementById('km-ai-faq-suggestions');
  const guideSections = new Set(['install', 'timeline', 'group', 'dm', 'safety', 'profile', 'invite']);
  const followUp = {
    unclear: 'どの機能について知りたいですか？「画像付きで投稿するには？」のように、機能名を入れて聞いてください。',
    multiple: '質問を1つずつ送ってください。たとえば、まず「通知をオンにするには？」と聞いてみてください。',
    unrelated: 'このチャットでは、キメ友の使い方をご案内しています。投稿やDM、通知などについて質問できます。',
  };
  let request = 0;
  let previousTopic = null;

  function addLine(entry, message, link) {
    const line = document.createElement('p');
    line.textContent = message;
    if (link) {
      const a = document.createElement('a');
      a.href = link.href;
      a.textContent = link.label;
      line.append(document.createElement('br'), a);
    }
    entry.append(line);
  }

  function addMessage(speaker, message, link, extra) {
    const entry = document.createElement('div');
    entry.className = 'km-ai-faq-message';
    entry.toggleAttribute('data-self', speaker === 'あなた');
    const label = document.createElement('strong');
    label.textContent = speaker;
    entry.append(label);
    addLine(entry, message, link);
    if (extra) addLine(entry, extra.answer, guideLink(extra.guide));
    log.append(entry);
    log.scrollTop = log.scrollHeight;
  }

  function guideLink(guide) {
    return { href: './guide.html#' + guide, label: '使い方ガイドで詳しく見る' };
  }

  function clearConversation() {
    request++;
    previousTopic = null;
    input.value = '';
    send.disabled = false;
    status.textContent = '';
    log.replaceChildren();
    reset.hidden = true;
    suggestions.hidden = false;
  }
  window.addEventListener('km-nav-ready', clearConversation);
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
    reset.hidden = false;
    suggestions.hidden = true;
    input.value = '';
    send.disabled = true;
    status.textContent = '回答を探しています…';

    try {
      const { data, error } = await window.client.functions.invoke('kimetomo-typesafe', {
        body: { mode: 'faq', message: question, previous_topic: previousTopic },
      });
      if (!isCurrent()) return;
      if (error) throw error;
      if (data?.status === 'answered' && typeof data.answer === 'string' && guideSections.has(data.guide)) {
        previousTopic = typeof data.topic === 'string' ? data.topic : null;
        const extra = typeof data.extra?.answer === 'string' && guideSections.has(data.extra.guide) ? data.extra : null;
        addMessage('キメ友AI', data.answer, guideLink(data.guide), extra);
      } else if (Object.hasOwn(followUp, data?.status)) {
        if (data.status === 'unrelated') previousTopic = null;
        addMessage('キメ友AI', followUp[data.status]);
      } else if (data?.status === 'unmatched') {
        previousTopic = null;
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
