// ⚙ Options → General, 🔊 Text to speech: settings of this device (engine, voice, speed) and, with Piper, its state
// on the PC (installed from the PC only).
import { esc } from '../core/dom.js';
import { speechSettings, saveSpeechSettings, deviceVoices, deviceSpeechSupported, piperStatus, installPiper, play, stop } from '../services/speech.js';
import { t } from '../i18n/index.js';

const RATES = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.5, 1.8];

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
