// チャットの文章から、本人が確認できる設定変更の候補だけを作る。
(function () {
  const profile = {
    '表示名': ['display_name', 'my-profile-name'],
    '自己紹介': ['bio', 'my-profile-bio'],
    '性別': ['gender', 'my-profile-gender'],
    '年齢': ['age_range', 'my-profile-age'],
    '年齢層': ['age_range', 'my-profile-age'],
    '住んでいる地域': ['prefecture', 'my-profile-pref'],
    '地域': ['prefecture', 'my-profile-pref'],
    '都道府県': ['prefecture', 'my-profile-pref'],
  };
  const pushKinds = [
    [/^(?:グループ(?:チャット)?で自分への返信|グループ(?:チャット)?の返信)$/, 'chat_reply', 'グループチャットで自分への返信'],
    [/^グループ(?:チャット)?(?:の新着)?$/, 'chat', 'グループチャットの新着'],
    [/^(?:DM|個人チャット)(?:の新着)?$/i, 'dm', 'DM'],
    [/^(?:自分の)?投稿へのコメント$/, 'comment', '自分の投稿へのコメント'],
    [/^(?:自分の)?コメントへの返信$/, 'reply', '自分のコメントへの返信'],
    [/^(?:(?:自分の)?(?:投稿・コメント|投稿やコメント)への)?リアクション$/, 'reaction', 'リアクション'],
    [/^画像(?:つき|付き)(?:の新しい)?投稿$/, 'image_post', '画像つきの新しい投稿'],
    [/^(?:その他のお知らせ|運営からのお知らせ)$/, 'admin_notice', 'その他のお知らせ'],
  ];
  const guide = (setting, answer) => ({ setting, answer });
  const proposal = (adapter, key, value, label, after, setting, note = '') => ({
    adapter, key, value, setting, change: true,
    summary: label + ' → ' + after,
    answer: label + 'を「' + after + '」に変更しますか？' + note,
  });
  const stripQuotes = text => text.replace(/^「([\s\S]*)」$|^『([\s\S]*)』$/u, (_, a, b) => a ?? b);
  const trim = message => message.trim().replace(/[。！!]+$/u, '');
  const cleared = text => /^(?:未設定|選ばない|選択しない|なし|消す|空欄|非設定|設定しない)$/.test(text);
  const actions = {
    profile: 'kmAiProfileChange',
    safety: 'kmAiSafetyChange',
    pushKind: 'kmAiPushKindChange',
    email: 'kmAiEmailChange',
    device: 'kmAiDevicePushChange',
  };

  function matchProfile(text) {
    const spec = text.match(/^(?:私の)?(表示名|自己紹介|性別|年齢層?|住んでいる地域|地域|都道府県)を\s*(?:([\s\S]*?)\s*(?:に)?(?:変えて(?:ください)?|変更して(?:ください)?|設定して(?:ください)?|にして(?:ください)?|にしたい|にする)|(?:消して|空欄にして|未設定にして))$/u);
    if (!spec) return;
    const label = spec[1];
    const [key, id] = profile[label];
    let data = stripQuotes((spec[2] || '').trim());
    if (cleared(data)) data = '';
    if (key === 'display_name' || key === 'bio') {
      const limit = key === 'display_name' ? 60 : 200;
      if ((key === 'display_name' && !data) || data.length > limit) {
        return guide('profile', label + 'は' + (key === 'display_name' ? '1〜' : '') + limit + '文字以内で入力してください。');
      }
      return proposal('profile', key, data, label, data || '空欄', 'profile');
    }
    if (key === 'gender') {
      if (/^(?:男性?|♂)$/u.test(data)) data = 'male';
      else if (/^(?:女性?|♀)$/u.test(data)) data = 'female';
    }
    const choices = [...(document.getElementById(id)?.options ?? [])];
    if (key === 'age_range') {
      data = data.normalize('NFKC').replace(/歳|\s/g, '').replace(/[~〜～−–—]/g, '-').replace(/^51(?:以上|\+)$/, '51+');
      if (/^\d{2,3}$/.test(data)) {
        const age = Number(data);
        if (age >= 18) data = age <= 25 ? '18-25' : age <= 30 ? '26-30' : age <= 37 ? '31-37' : age <= 43 ? '38-43' : age <= 50 ? '44-50' : '51+';
      }
    }
    const selected = choices.find(option => option.value === data || option.textContent.trim() === data);
    if (data && !selected) return guide('profile', label + 'はプロフィールの選択肢から指定してください。');
    return proposal('profile', key, selected?.value || null, label, selected?.textContent.trim() || '未設定', 'profile',
      key === 'gender' ? ' 性別の登録内容は、女性だけの部屋の参加条件にも影響する場合があります。' : '');
  }

  function matchNotification(text) {
    const match = text.match(/^(.+?)(?:を|は)\s*(オン|オフ)(?:に)?(?:して(?:ください)?|する|したい|設定して(?:ください)?)$/u);
    if (!match) return;
    const topic = match[1].trim();
    const on = match[2] === 'オン';
    const next = match[2];
    if (/^(?:(?:この端末|スマホ|ブラウザー)の)?(?:プッシュ通知|通知)$/u.test(topic)) {
      return proposal('device', '', on, 'この端末のプッシュ通知', next, 'push');
    }
    if (/^(?:ロック画面に名前を出さない|通知の名前を隠す)(?:設定)?$/u.test(topic)) {
      return proposal('pushKind', 'discreet', on, 'ロック画面に名前を出さない設定', next, 'push');
    }
    const email = topic.match(/^(DM|個人チャット|返信|コメント|コメント・返信)のメール通知$/iu);
    if (email) return proposal('email', /^(?:DM|個人チャット)$/iu.test(email[1]) ? 'dm' : 'reply', on, topic, next, 'email');
    if (topic === 'メール通知') return proposal('email', 'both', on, 'DMとコメント・返信のメール通知', next, 'email');
    const subject = topic.replace(/(?:の)?(?:プッシュ)?通知$/u, '');
    if (subject === topic) return;
    const kind = pushKinds.find(([pattern]) => pattern.test(subject));
    if (kind) return proposal('pushKind', kind[1], on, kind[2] + 'のプッシュ通知', next, 'push');
  }

  function interpret(message) {
    const text = trim(message);
    if (/^(?:AI(?:チャット)?で)?(?:変更できる設定|設定一覧|設定の一覧|何の設定を変えられる|設定を変更したい|設定を変えたい)(?:を(?:見せて|教えて)|[？?])?$/iu.test(text)) {
      return { answer: 'プロフィール（表示名・自己紹介・性別・年齢層・地域）、DMの受信範囲、性別や🌷の印の表示、プッシュ通知とメール通知を変更できます。たとえば「表示名を『たろう』に変えて」「DMは自分から送った相手だけにして」「DMのプッシュ通知をオフにして」と入力してください。' };
    }
    if (/^(?:(?:私の|キメ友の|登録した|新しい)?(?:パスワード|確認コード|認証コード|二段階認証|2段階認証|ユーザー名|プロフィール写真|アイコン写真|(?:通知用の|登録済みの)?メールアドレス))/u.test(text)) {
      if (/確認コード|認証コード|パスワード|二段階認証|2段階認証/.test(text)) {
        return { answer: 'パスワードや認証コードはチャットに書かず、本人確認ができる画面で入力してください。二段階認証は、利用できるアカウントの管理画面から設定できます。', sensitive: true };
      }
      if (/メールアドレス/.test(text)) return { ...guide('email', 'メールアドレスの登録や変更は、メール通知の設定から行ってください。確認メールを使うため、アドレスは設定画面に直接入力してください。'), sensitive: true };
      if (/写真/.test(text)) return guide('profile', 'プロフィール写真は、プロフィールの編集から選んでください。');
      return { answer: 'ユーザー名は登録後に変更できません。「表示名を○○に変えて」と入力すると、表示名を変更できます。' };
    }
    if (/^(?:DM|個人チャット)(?:の受信設定)?(?:を|は|の受け取りを)\s*(?:自分から送った相手(?:から)?(?:だけ|のみ)|知らない人から受け取らないよう)(?:に)?(?:(?:変更|設定)?して(?:ください)?|にしたい|にする)$/iu.test(text)
      || /^知らない人から(?:の)?(?:DM|個人チャット)(?:を受け取らないようにして(?:ください)?|を減らしたい|が来ないようにしたい)$/iu.test(text)) {
      return proposal('safety', 'dm_policy', 'known', 'DMを受け取る相手', '自分から送った相手だけ', 'dm');
    }
    if (/^(?:DM|個人チャット)(?:の受信設定)?(?:を|は|の受け取りを)\s*(?:誰からでも(?:受け取る)?|全員から(?:受け取る)?)(?:よう)?(?:に)?(?:(?:変更|設定)?して(?:ください)?|にしたい|にする)$/iu.test(text)) {
      return proposal('safety', 'dm_policy', 'all', 'DMを受け取る相手', '誰からでも受け取る', 'dm');
    }
    const visibility = text.match(/^(性別(?:の表示)?|🌷(?:の印)?|女性の印|女性のマーク)(?:を|は)(?:(非表示に|表示しないように|隠|表示|表示するように|出さないように|出すように)(?:して(?:ください)?|す|したい)|表示しないで(?:ください)?|出さないで(?:ください)?)$/u);
    if (visibility) {
      const show = /^(?:表示|表示するように|出すように)$/.test(visibility[2] || '');
      const gender = visibility[1].startsWith('性別');
      return proposal('safety', gender ? 'gender_hidden' : 'women_badge', gender ? !show : show,
        gender ? '性別の表示' : '🌷の印', show ? '表示する' : '表示しない', 'dm');
    }
    return matchNotification(text) ?? matchProfile(text);
  }

  window.kmAiSettings = {
    interpret,
    apply(uid, item) {
      if (!item?.change || !Object.hasOwn(actions, item.adapter)) return false;
      const change = window[actions[item.adapter]];
      if (typeof change !== 'function') return false;
      return item.adapter === 'device' ? change(uid, item.value) : change(uid, item.key, item.value);
    },
  };
})();
