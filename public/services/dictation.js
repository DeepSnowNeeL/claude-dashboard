// Dictation (spec docs/specs/2026-12-01-dictation.md): the microphone recorded as 16 kHz mono PCM (what Whisper reads;
// it does not read the browser's webm), turned into a WAV and transcribed by Whisper on the PC (/api/stt).
import { signal } from '../core/signals.js';
import { api } from '../core/api.js';
import { read, write } from '../core/storage.js';

/** `{ state: 'recording' | 'transcribing', since, seconds, level }` or null. */
export const dictation = signal(null);

export const sttStatus = () => api('/api/stt');
export const installWhisper = () => api('/api/stt/install', {});
export const dictationSettings = () => ({ mic: '', words: '', ...read('dash-stt', {}) });
export const saveDictationSettings = patch => write('dash-stt', { ...dictationSettings(), ...patch });
export const dictationSupported = () => Boolean(navigator.mediaDevices?.getUserMedia);

/** Microphones of this device (names known once the microphone was allowed). */
export async function microphones() {
  return (await navigator.mediaDevices?.enumerateDevices() || []).filter(d => d.kind === 'audioinput');
}

const RATE = 16000;
// Sends the samples of each render quantum to the page
const WORKLET = `registerProcessor('dash-pcm', class extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; }
});`;

let rec = null; // { stream, ctx, chunks, timer }

export async function start() {
  if (rec || dictation()) return;
  const { mic } = dictationSettings();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { deviceId: mic ? { ideal: mic } : undefined, channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const ctx = new AudioContext({ sampleRate: RATE });
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const node = new AudioWorkletNode(ctx, 'dash-pcm');
  const chunks = [];
  let level = 0;
  node.port.onmessage = e => {
    chunks.push(e.data);
    let sum = 0;
    for (const v of e.data) sum += v * v;
    level = Math.max(level * 0.85, Math.sqrt(sum / e.data.length));
  };
  ctx.createMediaStreamSource(stream).connect(node);
  const since = Date.now();
  rec = { stream, ctx, chunks };
  const tick = () => dictation.set({ state: 'recording', since, seconds: Math.floor((Date.now() - since) / 1000), level: Math.min(1, level * 4) });
  tick();
  rec.timer = setInterval(tick, 100);
}

function release() {
  if (!rec) return [];
  clearInterval(rec.timer);
  rec.stream.getTracks().forEach(tr => tr.stop());
  rec.ctx.close().catch(() => {});
  const { chunks } = rec;
  rec = null;
  return chunks;
}

export function cancel() { release(); dictation.set(null); }

function wav(chunks) {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const b = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, RATE, true);
  b.setUint32(28, RATE * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true);
  text(36, 'data'); b.setUint32(40, n * 2, true);
  let at = 44;
  for (const c of chunks) for (const v of c) { b.setInt16(at, Math.max(-1, Math.min(1, v)) * 0x7fff, true); at += 2; }
  return new Blob([b], { type: 'audio/wav' });
}

/** Ends the recording and returns its text ('' when nothing was said); `prompt`: words to spell right. */
export async function finish(prompt = '') {
  const seconds = dictation()?.seconds || 0;
  const chunks = release();
  if (!chunks.length) { dictation.set(null); return ''; }
  dictation.set({ state: 'transcribing', seconds });
  try {
    const r = await fetch(`/api/stt?prompt=${encodeURIComponent(prompt)}`, { method: 'POST', headers: { 'x-dash': '1', 'Content-Type': 'audio/wav' }, body: wav(chunks) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j.text || '';
  } finally { dictation.set(null); }
}
