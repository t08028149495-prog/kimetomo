import { HELP_UNAVAILABLE } from './help-search.js';

const marker = 'HELP_SEARCH';
const encoder = new TextEncoder();

export function chatStream(run, headers) {
  const abort = new AbortController();
  const stream = new ReadableStream({
    start(controller) {
      const emit = event => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      };
      void Promise.resolve().then(async () => {
        try {
          emit({ type: 'done', data: await run(emit, abort.signal) });
        } catch (error) {
          const status = Number(error?.status || error?.statusCode);
          emit({ type: 'error', status: status === 429 ? 'daily_limit' : 'unavailable' });
        } finally {
          if (!abort.signal.aborted) controller.close();
        }
      });
    },
    cancel() { abort.abort(); },
  });
  return new Response(stream, {
    headers: { ...headers, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function readModelStream(stream, emit, signal) {
  if (!stream?.getReader) throw new Error('Missing AI stream');
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) cancel();
  let buffer = '';
  let text = '';
  let sent = 0;
  let finished = false;
  try {
    while (!finished) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.length > 65536) throw new Error('AI event too large');
      let end;
      while ((end = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, end).trim();
        buffer = buffer.slice(end + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') { finished = true; break; }
        const event = JSON.parse(payload);
        if (event.error) throw new Error('AI stream failed');
        const choice = event.choices?.[0];
        const part = choice?.delta?.content ?? event.response;
        if (typeof part === 'string') {
          text = (text + part).trimStart().slice(0, 1200);
          const head = text.toUpperCase();
          if (head && !marker.startsWith(head) && !head.startsWith(marker) && text.length > sent) {
            emit({ type: 'delta', text: text.slice(sent) });
            sent = text.length;
          }
        }
        if (choice?.finish_reason === 'stop' || choice?.finish_reason === 'length' || event.done === true) finished = true;
      }
    }
    if (!finished || !text.trim() || signal.aborted) throw new Error('Incomplete AI stream');
    return text.toUpperCase().startsWith(marker) && !/^HELP_SEARCH\s*:/i.test(text) ? HELP_UNAVAILABLE : text.trim();
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}
