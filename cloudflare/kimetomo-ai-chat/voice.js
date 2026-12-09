export const SPEECH_MODEL = '@cf/openai/whisper-large-v3-turbo';
const LIMIT = 44 + 16000 * 30 * 2;

export async function readVoice(request) {
  if (request.headers.get('content-type') !== 'audio/wav' || !request.body) return;
  const bytes = new Uint8Array(LIMIT);
  const reader = request.body.getReader();
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > LIMIT) {
      await reader.cancel();
      return;
    }
    bytes.set(value, length);
    length += value.length;
  }
  if (length <= 44 || length % 2 !== 0) return;
  const view = new DataView(bytes.buffer, 0, length);
  if (view.getUint32(0) !== 0x52494646 || view.getUint32(4, true) !== length - 8
    || view.getUint32(8) !== 0x57415645 || view.getUint32(12) !== 0x666d7420
    || view.getUint32(16, true) !== 16 || view.getUint16(20, true) !== 1
    || view.getUint16(22, true) !== 1 || view.getUint32(24, true) !== 16000
    || view.getUint32(28, true) !== 32000 || view.getUint16(32, true) !== 2
    || view.getUint16(34, true) !== 16 || view.getUint32(36) !== 0x64617461
    || view.getUint32(40, true) !== length - 44) return;
  let binary = '';
  for (let i = 0; i < length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, length)));
  return btoa(binary);
}
