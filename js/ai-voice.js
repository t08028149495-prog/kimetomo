(() => {
  const duration = 30;
  const sampleRate = 16000;

  async function wav(chunks, mimeType) {
    const audio = new AudioContext();
    try {
      const decoded = await audio.decodeAudioData(await new Blob(chunks, { type: mimeType }).arrayBuffer());
      const count = Math.min(sampleRate * duration, Math.floor(decoded.duration * sampleRate));
      if (!count) throw new Error('empty audio');
      const render = new OfflineAudioContext(1, count, sampleRate);
      const source = render.createBufferSource();
      source.buffer = decoded;
      source.connect(render.destination);
      source.start();
      const pcm = (await render.startRendering()).getChannelData(0);
      const bytes = new DataView(new ArrayBuffer(44 + count * 2));
      for (const [offset, label] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']]) {
        for (let i = 0; i < label.length; i++) bytes.setUint8(offset + i, label.charCodeAt(i));
      }
      for (const [offset, value] of [[4, bytes.byteLength - 8], [16, 16], [24, sampleRate], [28, sampleRate * 2], [40, count * 2]]) {
        bytes.setUint32(offset, value, true);
      }
      for (const [offset, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) bytes.setUint16(offset, value, true);
      for (let i = 0; i < count; i++) bytes.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
      return bytes.buffer;
    } finally {
      void audio.close().catch(() => {});
    }
  }

  function attach(form, input, status, session, available, base) {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.AudioContext || !window.OfflineAudioContext) return;
    const mic = document.createElement('button');
    mic.type = 'button';
    mic.className = 'ghost km-ai-image-button';
    mic.textContent = '音声';
    mic.setAttribute('aria-label', '音声で入力');
    mic.title = '音声で入力';
    form.querySelector('.km-ai-input-tools').append(mic);
    let current;

    function stop(job) {
      clearTimeout(job.timer);
      if (job.recorder?.state === 'recording') job.recorder.stop();
      job.stream?.getTracks().forEach(track => track.stop());
    }
    function cancel() {
      if (!current) return;
      const job = current;
      current = undefined;
      job.abort.abort();
      stop(job);
      mic.disabled = false;
      mic.textContent = '音声';
      mic.title = '音声で入力';
      mic.setAttribute('aria-label', '音声で入力');
    }

    mic.addEventListener('click', async () => {
      if (current?.recorder?.state === 'recording') {
        stop(current);
        return;
      }
      const { user, client } = session();
      if (current || !available() || !user || !client || form.querySelector('[type=submit]').disabled) return;
      if (!confirm('最大30秒だけ録音し、文字起こしのためCloudflareに送ります。録音しますか？')) return;
      const job = current = { abort: new AbortController() };
      const active = () => current === job && available() && session().user?.id === user.id;
      mic.disabled = true;
      try {
        job.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active()) {
          stop(job);
          if (current === job) cancel();
          return;
        }
        const chunks = [];
        const recorder = job.recorder = new MediaRecorder(job.stream);
        recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
        recorder.addEventListener('error', () => {
          if (active()) status.textContent = '録音できませんでした。';
          if (current === job) cancel();
        });
        recorder.addEventListener('stop', async () => {
          if (!active()) { if (current === job) cancel(); return; }
          status.textContent = '文字に起こしています…';
          mic.disabled = true;
          try {
            const { data } = await client.auth.getSession();
            const token = data?.session?.access_token;
            if (!token || !active()) return;
            const bytes = await wav(chunks, recorder.mimeType);
            if (!active()) return;
            const reply = await fetch(base + '/transcribe', {
              method: 'POST', signal: job.abort.signal,
              headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'audio/wav' }, body: bytes,
            });
            if (!active()) return;
            if (reply.status === 429) {
              status.textContent = 'AIの利用上限に達しました。時間をおいてお試しください。';
              return;
            }
            const result = await reply.json();
            if (!reply.ok || typeof result.text !== 'string') throw new Error('transcription failed');
            if (!active()) return;
            const separator = input.value && !/\s$/.test(input.value) ? '\n' : '';
            const space = input.maxLength - input.value.length - separator.length;
            if (!result.text || space <= 0) {
              status.textContent = result.text ? '入力欄に空きがありません。' : '聞き取れませんでした。';
              return;
            }
            input.value += separator + result.text.slice(0, space);
            status.textContent = result.text.length > space ? '入る分まで入力しました。送る前に内容を確認してください。' : '文字に起こしました。送る前に内容を確認してください。';
            input.focus();
          } catch {
            if (active()) status.textContent = '文字起こしができませんでした。時間をおいて試してください。';
          } finally {
            if (current === job) cancel();
          }
        }, { once: true });
        recorder.start();
        job.timer = setTimeout(() => stop(job), duration * 1000);
        mic.disabled = false;
        mic.textContent = '録音停止';
        mic.title = '録音停止して文字にする';
        mic.setAttribute('aria-label', '録音停止して文字にする');
        status.textContent = '録音中。マイクをもう一度押すと止まります。最大30秒です。';
      } catch {
        if (active()) status.textContent = '録音できませんでした。マイクの許可を確認してください。';
        if (current === job) cancel();
      }
    });
    window.addEventListener('pagehide', cancel);
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
    return { cancel, busy: () => Boolean(current) };
  }

  window.kmAiVoice = { attach };
})();
