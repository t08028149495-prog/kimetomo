function authorized(request, env) {
  const secret = env.DELIVERY_KEY;
  const supplied = request.headers.get('x-kimetomo-delivery-key') || '';
  if (typeof secret !== 'string' || !/^[a-f0-9]{64}$/.test(supplied) || supplied.length !== secret.length) return false;
  const encode = new TextEncoder();
  return crypto.subtle.timingSafeEqual(encode.encode(secret), encode.encode(supplied));
}

const positiveInteger = value => typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value);

export async function deliver(request, env, path, readJson) {
  if (!authorized(request, env)) return new Response(null, { status: 403 });
  const { body, tooLarge } = await readJson(request, path.endsWith('/push') ? 256 : 200000);
  if (!body) return new Response(null, { status: tooLarge ? 413 : 400 });
  if (path.endsWith('/push')) {
    if (!positiveInteger(body.noticeId) || !positiveInteger(body.subscriptionId)) return new Response(null, { status: 400 });
    if (!env.PUSH_RETRY) return new Response(null, { status: 503 });
    await env.PUSH_RETRY.send({ noticeId: body.noticeId, subscriptionId: body.subscriptionId }, { delaySeconds: 30 });
    return new Response(null, { status: 202 });
  }
  if (!env.EMAIL) return new Response(null, { status: 503 });
  if (typeof body.to !== 'string' || !/^[^@\s,<>]+@[^@\s,<>]+$/.test(body.to)
    || typeof body.subject !== 'string' || !/^(?:【キメ友】招待リンクが届きました|【キメ友】パスワードの再設定|【キメ友】パスワードを変更しました)$/u.test(body.subject)
    || typeof body.text !== 'string' || typeof body.html !== 'string') return new Response(null, { status: 400 });
  const qr = body.qr;
  if (qr !== undefined && (typeof qr !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(qr))) return new Response(null, { status: 400 });
  await env.EMAIL.send({
    from: { email: 'noreply@delivery.kimetomo.com', name: 'キメ友' },
    to: body.to, subject: body.subject, text: body.text, html: body.html,
    ...(qr ? { attachments: [{ filename: 'kimetomo-qr.png', type: 'image/png', content: qr, disposition: 'attachment' }] } : {}),
  });
  return new Response(null, { status: 202 });
}

export async function retryPush(batch, env) {
  await Promise.all(batch.messages.map(async message => {
    try {
      const response = await fetch(env.SUPABASE_URL + '/functions/v1/send-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-kimetomo-delivery-key': env.DELIVERY_KEY },
        body: JSON.stringify(message.body),
        signal: AbortSignal.timeout(12000),
      });
      if (response.ok || response.status === 400 || response.status === 404 || response.status === 410) message.ack();
      else message.retry();
    } catch {
      message.retry();
    }
  }));
}
