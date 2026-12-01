// ▶ of a Claude answer (read aloud), highlight of the block being read and the reading bar above the input
// (spec docs/specs/2026-12-01-text-to-speech.md). The player itself is services/speech.js.
import { $, toast } from '../../core/dom.js';
import { effect } from '../../core/signals.js';
import { speakable, sentences } from '../../core/speech-text.js';
import { speaking, play, pause, resume, stop, speechSettings, setRate, nextRate } from '../../services/speech.js';
import { t } from '../../i18n/index.js';

/** Blocks read one after the other: paragraphs, headings, list items, table rows, code blocks. */
function blocksOf(answer) {
  const out = [];
  const walk = parent => {
    for (const n of parent.children) {
      if (n.matches('button, .stamp, hr')) continue;
      if (n.matches('ul, ol')) out.push(...[...n.children].filter(li => li.matches('li')));
      else if (n.matches('blockquote')) walk(n);
      else if (n.matches('.md-table, table')) out.push(...n.querySelectorAll('tr'));
      else out.push(n);
    }
  };
  walk(answer);
  return out;
}

function blockText(b) {
  if (b.matches('pre')) return t('conversation.speech.codeBlock');
  if (b.matches('tr')) return [...b.cells].map(c => c.textContent.trim()).filter(Boolean).join(', ');
  return b.textContent;
}

function chunksOf(answer) {
  return blocksOf(answer).flatMap((b, block) => sentences(speakable(blockText(b))).map(text => ({ text, block })));
}

const answerEl = id => $(`#feed .msg.answer[data-id="${CSS.escape(String(id))}"]`);

/** Button of an answer, in the state of the reading in progress. */
export const speechButton = ev => (speaking()?.id === ev.id
  ? `<button class="speak on" title="${t('conversation.speech.stop')}">■</button>`
  : `<button class="speak" title="${t('conversation.speech.play')}">▶</button>`);

export function attachSpeech(el, ev) {
  el.querySelector('.speak').addEventListener('click', () => {
    if (speaking()?.id === ev.id) return stop();
    play(ev.id, chunksOf(el), blocksOf(el).length);
  });
}

/** Reading bar: drawn into #speech-bar of the conversation (rebuilt with it: called again by renderCenter). */
export function renderSpeechBar() {
  const bar = $('#speech-bar');
  if (!bar) return;
  const s = speaking();
  bar.hidden = !s;
  if (!s) { bar.innerHTML = ''; return; }
  bar.innerHTML = `<span>🔊</span><button class="link where" title="${t('conversation.speech.show')}"><b>${t('conversation.speech.reading')}</b> · ${t('conversation.speech.paragraph', { n: s.block + 1, total: s.blocks })}</button>
    <button class="btn rate" data-act="rate" title="${t('conversation.speech.rate')}">${Number(speechSettings().rate).toLocaleString()}×</button>
    <button class="btn" data-act="toggle" title="${s.paused ? t('conversation.speech.resume') : t('conversation.speech.pause')}">${s.paused ? '▶' : '⏸'}</button>
    <button class="btn" data-act="stop" title="${t('conversation.speech.stop')}">■</button>`;
  bar.querySelector('[data-act="toggle"]').onclick = () => (speaking()?.paused ? resume() : pause());
  bar.querySelector('[data-act="stop"]').onclick = () => stop();
  bar.querySelector('[data-act="rate"]').onclick = () => setRate(nextRate(Number(speechSettings().rate)));
  bar.querySelector('.where').onclick = () => $('#feed .speaking-block')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

export function mountSpeech() {
  let previous = null;
  effect(() => {
    const s = speaking();
    // Button of the answer that stopped or started being read
    for (const id of new Set([previous?.id, s?.id])) {
      const el = id == null ? null : answerEl(id);
      const button = el?.querySelector('.speak');
      if (!button) continue;
      const on = s?.id === id;
      button.classList.toggle('on', on);
      button.textContent = on ? '■' : '▶';
      button.title = on ? t('conversation.speech.stop') : t('conversation.speech.play');
    }
    document.querySelectorAll('#feed .speaking-block').forEach(b => b.classList.remove('speaking-block'));
    const el = s && answerEl(s.id);
    el && blocksOf(el)[s.block]?.classList.add('speaking-block');
    previous = s;
    renderSpeechBar();
  });
  document.addEventListener('speech-error', e => toast(t('conversation.speech.error', { message: e.detail })));
}
