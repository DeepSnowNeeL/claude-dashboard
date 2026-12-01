// ⚙ Options → General, 🔊 Text to speech: settings of this device (engine, voice, speed) and, with Piper, its state
// on the PC (installed from the PC only); 🎤 Dictation: microphone and Whisper's state (PC only).
import { esc } from '../core/dom.js';
import { RATES, speechSettings, saveSpeechSettings, deviceVoices, deviceSpeechSupported, piperStatus, installPiper, play, stop } from '../services/speech.js';
import { dictationSettings, saveDictationSettings, dictationSupported, microphones, sttStatus, installWhisper } from '../services/dictation.js';
import { t } from '../i18n/index.js';

export async function renderSpeechOptions(el, onPc) {
  const s = speechSettings();
  const voices = deviceVoices();
  el.innerHTML = `<h4>🔊 ${t('options.speech.title')}</h4>
    <label>${t('options.speech.engine')}
      <select id="opt-tts-engine">${['device', 'piper'].map(k => `<option value="${k}" ${s.engine === k ? 'selected' : ''}>${t(`options.speech.engines.${k}`)}</option>`).join('')}</select></label>
    ${s.engine === 'device' ? `<label>${t('options.speech.voice')}
      <select id="opt-tts-voice">${voices.length ? `<option value="">${t('options.speech.voiceAuto', { name: esc(voices[0].name) })}</option>`
        + voices.map(v => `<option value="${esc(v.voiceURI)}" ${s.voice === v.voiceURI ? 'selected' : ''}>${esc(v.name)}</option>`).join('')
        : `<option>${deviceSpeechSupported() ? t('options.speech.noVoice') : t('options.speech.unsupported')}</option>`}</select></label>
      <div class="m">${t('options.speech.voiceHelp')}</div>` : '<div class="m" id="opt-tts-piper">…</div>'}
    <label>${t('options.speech.rate')}
      <select id="opt-tts-rate">${RATES.map(r => `<option value="${r}" ${Number(s.rate) === r ? 'selected' : ''}>${r.toLocaleString()}×</option>`).join('')}</select></label>
    <button class="btn" id="opt-tts-test">▶ ${t('options.speech.test')}</button>
    <div class="m">${t('options.speech.perDevice')}</div>`;
  el.querySelector('#opt-tts-engine').onchange = e => { stop(); saveSpeechSettings({ engine: e.target.value }); renderSpeechOptions(el, onPc); };
  const voice = el.querySelector('#opt-tts-voice');
  if (voice) voice.onchange = e => saveSpeechSettings({ voice: e.target.value });
  el.querySelector('#opt-tts-rate').onchange = e => saveSpeechSettings({ rate: Number(e.target.value) });
  el.querySelector('#opt-tts-test').onclick = () => play('options-test', [{ text: t('options.speech.testText'), block: 0 }], 1);
  // The voices of the device often arrive after the first call (Chrome): drawn again once known
  if (s.engine === 'device' && !voices.length && deviceSpeechSupported()) speechSynthesis.addEventListener('voiceschanged', () => el.isConnected && renderSpeechOptions(el, onPc), { once: true });
  if (s.engine === 'piper') renderPiper(el.querySelector('#opt-tts-piper'), onPc);
}

async function renderPiper(box, onPc) {
  let st;
  try { st = await piperStatus(); } catch (e) { box.textContent = e.message; return; }
  if (!box.isConnected) return;
  if (st.installed) { box.innerHTML = `<span class="ok">${t('options.speech.piperReady', { voice: esc(st.voice) })}</span>`; return; }
  if (st.installing) {
    box.textContent = t('options.speech.installing');
    setTimeout(() => renderPiper(box, onPc), 2000);
    return;
  }
  box.innerHTML = `${st.error ? `<div class="err">${t('options.speech.installError', { message: esc(st.error) })}</div>` : ''}
    ${!st.supported ? t('options.speech.piperUnsupported')
      : onPc ? `${t('options.speech.piperMissing')} <button class="btn" id="opt-tts-install">${t('options.speech.install')}</button>`
      : t('options.speech.piperFromPc')}`;
  box.querySelector('#opt-tts-install')?.addEventListener('click', async () => {
    try { await installPiper(); } catch (e) { alert(e.message); }
    renderPiper(box, onPc);
  });
}

// --- 🎤 Dictation (PC only): microphone of this device and Whisper's state ---------------------------------------
export async function renderDictationOptions(el, onPc) {
  if (!dictationSupported()) { el.innerHTML = ''; return; }
  const { mic, words } = dictationSettings();
  const mics = await microphones().catch(() => []);
  el.innerHTML = `<h4>🎤 ${t('options.dictation.title')}</h4>
    <div class="m">${t('options.dictation.help')}</div>
    <label>${t('options.dictation.mic')}
      <select id="opt-stt-mic"><option value="">${t('options.dictation.micDefault')}</option>
        ${mics.filter(d => d.deviceId && d.deviceId !== 'default').map(d => `<option value="${esc(d.deviceId)}" ${mic === d.deviceId ? 'selected' : ''}>${esc(d.label || d.deviceId.slice(0, 8))}</option>`).join('')}</select></label>
    <label>${t('options.dictation.words')}
      <textarea id="opt-stt-words" rows="3" placeholder="${esc(t('options.dictation.wordsPlaceholder'))}">${esc(words)}</textarea></label>
    <div class="m">${t('options.dictation.wordsHelp')}</div>
    <div class="m" id="opt-stt-state">…</div>`;
  el.querySelector('#opt-stt-mic').onchange = e => saveDictationSettings({ mic: e.target.value });
  el.querySelector('#opt-stt-words').onchange = e => saveDictationSettings({ words: e.target.value });
  renderWhisper(el.querySelector('#opt-stt-state'), onPc);
}

async function renderWhisper(box, onPc) {
  let st;
  try { st = await sttStatus(); } catch (e) { box.textContent = e.message; return; }
  if (!box.isConnected) return;
  if (st.installed && !st.installing) { box.innerHTML = `<span class="ok">${t('options.dictation.ready', { where: t(`options.dictation.${st.gpu ? 'gpu' : 'cpu'}`) })}</span>`; return; }
  if (st.installing) {
    box.textContent = t('options.dictation.installing');
    setTimeout(() => renderWhisper(box, onPc), 2000);
    return;
  }
  box.innerHTML = `${st.error ? `<div class="err">${t('options.dictation.installError', { message: esc(st.error) })}</div>` : ''}
    ${!st.supported ? t('options.dictation.unsupported')
      : onPc ? `${t('options.dictation.missing')} <button class="btn" id="opt-stt-install">${t('options.dictation.install')}</button>`
      : t('options.dictation.fromPc')}`;
  box.querySelector('#opt-stt-install')?.addEventListener('click', async () => {
    try { await installWhisper(); } catch (e) { alert(e.message); }
    renderWhisper(box, onPc);
  });
}
