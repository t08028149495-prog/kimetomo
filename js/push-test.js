(() => {
  function control(getSession) {
    if (!navigator.serviceWorker || !window.PushManager) return null;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.textContent = 'この端末にテスト通知';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.className = 'small';
    const box = document.createElement('div');
    box.append(button, status);
    button.addEventListener('click', async () => {
      const { client, user } = getSession();
      if (!client || !user) return;
      const active = () => getSession().user?.id === user.id && box.isConnected;
      button.disabled = true;
      status.textContent = 'この端末の通知登録を確認しています…';
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        if (!active()) return;
        if (!subscription) {
          status.textContent = 'この端末の通知をオンにしてから試してください。';
          return;
        }
        const { data, error } = await client.functions.invoke('send-push', { body: { action: 'test', endpoint: subscription.endpoint } });
        const reply = data ?? await error?.context?.json?.().catch(() => null);
        if (!active()) return;
        if (reply?.status === 'sent') status.textContent = '通知サービスに送りました。この端末の通知を確認してください。';
        else if (reply?.status === 'rate_limit') status.textContent = '1分ほど待って、もう一度試してください。';
        else if (['expired', 'unregistered'].includes(reply?.status)) status.textContent = 'この端末の通知をオンにし直してから試してください。';
        else status.textContent = 'テスト通知を送れませんでした。時間をおいて試してください。';
      } catch {
        if (active()) status.textContent = 'テスト通知を送れませんでした。時間をおいて試してください。';
      } finally {
        button.disabled = false;
      }
    });
    return box;
  }

  window.kmPushTestControl = control;
  const settings = document.getElementById('push-settings');
  if (settings) {
    const test = control(() => ({ client: window.client, user: window.current }));
    const toggle = document.getElementById('kimetomo-push-button');
    if (test && toggle) {
      const sync = () => { test.hidden = toggle.dataset.on !== '1'; };
      sync();
      new MutationObserver(sync).observe(toggle, { attributes: true, attributeFilter: ['data-on'] });
      document.getElementById('kimetomo-push-status').after(test);
    }
  }
})();
