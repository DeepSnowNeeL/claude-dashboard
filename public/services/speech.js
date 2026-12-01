// Reading Claude's answers aloud, one at a time (spec docs/specs/2026-12-01-text-to-speech.md): the device voice
// (speechSynthesis, free and offline) or Piper on the PC (/api/tts, one WAV per chunk, the next one fetched while
// the current one plays). Settings per device in localStorage (`dash-tts`).
import { signal } from '../core/signals.js';
import { api } from '../core/api.js';
import { read, write } from '../core/storage.js';
import { language } from '../i18n/index.js';

/** Reading in progress: `{ id, chunk, chunks, block, blocks, paused }` (block: index of the block being read), or null. */
export const speaking = signal(null);

export const speechSettings = () => ({ engine: 'device', voice: '', rate: 1, ...read('dash-tts', {}) });
export const saveSpeechSettings = patch => write('dash-tts', { ...speechSettings(), ...patch });

export const piperStatus = () => api('/api/tts');
export const installPiper = () => api('/api/tts/install', {});

const synth = () => globalThis.speechSynthesis;
export const deviceSpeechSupported = () => Boolean(synth());

// Names of the good voices: Apple "Enhanced / Premium", Google and Microsoft "Natural / Neural" ones
const GOOD_VOICE = /premium|enhanced|améliorée|natural|neural|google|siri/i;
/** Voices of the interface language on this device, the best first. */
export function deviceVoices() {
  const lang = language();
  return (synth()?.getVoices() || []).filter(v => v.lang.toLowerCase().startsWith(lang))
    .sort((a, b) => GOOD_VOICE.test(b.name) - GOOD_VOICE.test(a.name) || b.localService - a.localService);
}

// --- Players ------------------------------------------------------------------------------------------------------

let run = 0; // incremented by each start and stop: a sequence that sees another value gives up
let audio = null;
let fetched = []; // Piper: promise of the blob URL of each chunk

function sayOnDevice(text, settings) {
  return new Promise((resolve, reject) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = language() === 'fr' ? 'fr-FR' : 'en-US';
    u.voice = deviceVoices().find(v => v.voiceURI === settings.voice) || deviceVoices()[0] || null;
    u.rate = settings.rate;
    u.onend = resolve;
    // Cancelled by stop or pause: not an error
    u.onerror = e => (e.error === 'interrupted' || e.error === 'canceled' ? resolve() : reject(new Error(e.error)));
    synth().speak(u);
  });
}

async function piperChunk(text, rate) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, rate }) });
    if (r.status === 429 && attempt < 10) { await new Promise(ok => setTimeout(ok, 400)); continue; } // Piper busy
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
    return URL.createObjectURL(await r.blob());
  }
}

// A few silent samples: started inside the click, they allow the later play() calls of this element on iOS
let silent = null;
function silence() {
  if (silent) return silent;
  const b = new DataView(new ArrayBuffer(44 + 200));
  [...'RIFF'].forEach((c, i) => b.setUint8(i, c.charCodeAt(0))); b.setUint32(4, 236, true);
  [...'WAVEfmt '].forEach((c, i) => b.setUint8(8 + i, c.charCodeAt(0)));
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true);
  b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true);
  [...'data'].forEach((c, i) => b.setUint8(36 + i, c.charCodeAt(0))); b.setUint32(40, 200, true);
  return (silent = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
}

function fetchChunk(i, chunks, settings) {
  if (!fetched[i]) {
    fetched[i] = piperChunk(chunks[i].text, settings.rate);
    fetched[i].catch(() => {}); // a failed prefetch is reported when its turn comes
  }
  return fetched[i];
}

function playOnPiper(i, chunks, settings) {
  if (chunks[i + 1]) fetchChunk(i + 1, chunks, settings);
  const mine = run;
  return fetchChunk(i, chunks, settings).then(url => new Promise((resolve, reject) => {
    if (mine !== run) return resolve();
    audio.onended = resolve;
    audio.onerror = () => reject(new Error(audio.error?.message || 'audio'));
    audio.src = url;
    audio.play().catch(reject);
  }));
}

function lockScreenControls(on) {
  const ms = navigator.mediaSession;
  if (!ms) return;
  ms.metadata = on ? new MediaMetadata({ title: 'Claude', artist: 'Claude Dashboard' }) : null;
  for (const [action, f] of [['play', resume], ['pause', pause], ['stop', stop]]) {
    try { ms.setActionHandler(action, on ? f : null); } catch { /* action not supported */ }
  }
}

/**
 * Reads `chunks` (`[{ text, block }]`) of the answer `id`, from chunk `from`. To call from the click itself: the
 * first sound starts inside it (iOS refuses a sound started later).
 */
export function play(id, chunks, blocks, from = 0) {
  if (!chunks.length) return;
  const same = speaking()?.id === id;
  stop(same);
  const mine = run;
  const settings = speechSettings();
  const piper = settings.engine === 'piper';
  if (piper) {
    audio ||= new Audio();
    if (!same) { audio.src = silence(); audio.play().catch(() => {}); }
    lockScreenControls(true);
  }
  (async () => {
    for (let i = from; i < chunks.length; i++) {
      if (mine !== run) return;
      speaking.set({ id, chunks, blocks, chunk: i, block: chunks[i].block, paused: false, piper });
      await (piper ? playOnPiper(i, chunks, settings) : sayOnDevice(chunks[i].text, settings));
    }
    if (mine === run) stop();
  })().catch(e => {
    if (mine !== run) return;
    stop();
    document.dispatchEvent(new CustomEvent('speech-error', { detail: e.message }));
  });
}

/** Pause: the device voice is cancelled (its pause is unreliable on Android) and starts the chunk again on resume. */
export function pause() {
  const s = speaking();
  if (!s || s.paused) return;
  if (s.piper) { audio?.pause(); speaking.set({ ...s, paused: true }); return; }
  run++;
  synth()?.cancel();
  speaking.set({ ...s, paused: true });
}

export function resume() {
  const s = speaking();
  if (!s?.paused) return;
  if (s.piper) { audio?.play(); speaking.set({ ...s, paused: false }); return; }
  play(s.id, s.chunks, s.blocks, s.chunk);
}

/** Speeds offered (options and the reading bar, which goes to the next one). */
export const RATES = [0.8, 1, 1.25, 1.5, 1.75, 2, 2.5];
export const nextRate = rate => RATES.find(r => r > rate + 0.01) || RATES[0];

/** New speed, kept for this device; a reading in progress starts its chunk again at it (Piper chunks fetched again). */
export function setRate(rate) {
  saveSpeechSettings({ rate });
  const s = speaking();
  if (!s) return;
  stop();
  play(s.id, s.chunks, s.blocks, s.chunk);
}

/** `keep`: the Piper chunks already fetched are kept (the same answer starts again from a chunk). */
export function stop(keep = false) {
  run++;
  synth()?.cancel();
  if (audio) { audio.pause(); audio.onended = audio.onerror = null; }
  if (!keep) {
    for (const p of fetched) p?.then(URL.revokeObjectURL, () => {});
    fetched = [];
    lockScreenControls(false);
    speaking.set(null);
  }
}
