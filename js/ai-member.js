(() => {
  const replyKinds = ['reply', 'comment', 'chat_reply'];
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const JST = 9 * 60 * 60 * 1000;
  const DAY = 24 * 60 * 60 * 1000;

  function intent(message) {
    const text = message.normalize('NFKC').replace(/[\s、。,]/gu, '');
    const asks = /[?？]|(?:ある|あった|来た|きた|届いた|届く|来る|くる|何件|何通|いくつ|どれ|見せて|教えて|確認したい|確認して|知りたい|ですか|なの|のか)$/u.test(text);
    if (!asks) return;
    const direct = /DM|個人チャット/iu.test(text);
    if (direct && /設定|許可|受信範囲|受け取れる|知らない人|誰から|だれから|自分から送った相手/u.test(text)
      && !/変えたい|変えて|変更したい|変更して|オフに|オンに|止めて|減らしたい|[^?？]だけにして/u.test(text)) return { type: 'dmSetting' };

    if (/ボタン|手順|設定|通知音|鳴|届か|試し|返信する|仕方|方法|やり方|とは|来ない/u.test(text)) return;
    const period = /昨日(?:から|以降|より|のあと)/u.test(text) ? 'sinceYesterday'
      : text.includes('昨日') ? 'yesterday' : text.includes('今日') ? 'today' : 'unread';
    const notifications = /(?:自分|私|わたし|僕|俺)(?:宛て?|に来た|に届いた|への)|未読|新着|昨日|今日|新しい/u.test(text);
    if (!notifications) return;
    const reply = /返信|コメント/u.test(text);
    if (reply || direct || /通知|お知らせ/u.test(text)) {
      const scope = reply && /だけ|のみ/u.test(text) && !direct ? 'replies' : direct && !reply ? 'dm' : 'both';
      return { type: 'inbox', period, scope };
    }
  }

  function startOfDay(period, now) {
    const jstMidnight = Math.floor((now + JST) / DAY) * DAY - JST;
    return new Date(jstMidnight - (['yesterday', 'sinceYesterday'].includes(period) ? DAY : 0)).toISOString();
  }

  const timestamp = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  function destination(item) {
    const date = Date.parse(item.created_at);
    const label = text => Number.isFinite(date) ? timestamp.format(date) + ' ' + text : text;
    if (item.kind === 'dm' && uuid.test(item.actor_id)) {
      return { label: label('未読DMを開く'), href: './dm.html?to=' + item.actor_id };
    }
    if (item.kind === 'chat_reply') {
      try {
        const url = new URL(item.url, 'https://kimetomo.com/');
        const room = url.searchParams.get('room');
        const msg = url.searchParams.get('msg');
        if (url.origin === 'https://kimetomo.com' && url.searchParams.get('tab') === 'chat'
          && (/^\d+$/u.test(room) || uuid.test(room)) && uuid.test(msg)) {
          return { label: label('グループの返信を開く'), href: './?tab=chat&room=' + room + '&msg=' + msg };
        }
      } catch {}
    }
    if (['reply', 'comment'].includes(item.kind) && uuid.test(item.ref_id)) {
      return { label: label('投稿の返信・コメントを開く'), href: './?post=' + item.ref_id };
    }
  }

  async function notices(client, owner, kinds, since, before) {
    let select = client.from('kimetomo_bell_notifications').select('kind,actor_id,ref_id,url,created_at', { count: 'exact' })
      .eq('recipient_id', owner).in('kind', kinds);
    select = since ? select.gte('created_at', since) : select.is('read_at', null);
    if (before) select = select.lt('created_at', before);
    const { data, count, error } = await select.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(4);
    if (error || !Array.isArray(data) || !Number.isFinite(count)) throw new Error('notification lookup failed');
    return { count, data };
  }

  async function answer(client, owner, question, now = Date.now()) {
    if (question.type === 'dmSetting') {
      const { data, error } = await client.from('kimetomo_user_profiles').select('dm_policy').eq('user_id', owner).maybeSingle();
      if (error || ![undefined, null, 'all', 'known'].includes(data?.dm_policy)) throw new Error('DM setting lookup failed');
      const answer = data?.dm_policy === 'known' ? '現在は、自分からDMを送った相手からだけ受け取る設定です。'
        : '現在は、誰からでもDMを受け取る設定です。';
      return { answer, setting: 'dm' };
    }
    const since = question.period === 'unread' ? undefined : startOfDay(question.period, now);
    const [replies, dm] = await Promise.all([
      question.scope === 'dm' ? null : notices(client, owner, replyKinds, since,
        question.period === 'yesterday' ? startOfDay('today', now) : undefined),
      question.scope === 'replies' ? null : notices(client, owner, ['dm'], undefined),
    ]);
    const period = { yesterday: '昨日の', sinceYesterday: '昨日からの', today: '今日の', unread: '未読の' }[question.period];
    const lines = [];
    if (replies) lines.push(period + '返信・コメントは' + replies.count + '件です。');
    if (dm) lines.push('未読DMは' + dm.count + '件です。');
    const links = [...(replies?.data ?? []), ...(dm?.data ?? [])].map(destination).filter(Boolean);
    const unique = [...new Map(links.map(item => [item.href, item])).values()];
    const actions = question.scope === 'both' ? [
      ...unique.filter(item => item.href.startsWith('./?')).slice(0, 2),
      ...unique.filter(item => item.href.startsWith('./dm.html')).slice(0, 2),
    ] : unique.slice(0, 4);
    if (dm?.count && !actions.some(item => item.href.startsWith('./dm.html'))) {
      actions.push({ label: 'DM一覧を開く', href: './dm.html' });
    }
    return { answer: lines.join('\n'), actions };
  }

  window.kmAiMember = { intent, answer };
})();
