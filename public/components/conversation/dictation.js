// 🎤 left of Send (spec docs/specs/2026-12-01-dictation.md): records, has Whisper on the PC transcribe, and puts the
// text at the cursor of the input, selected, never sent by itself. Ctrl+Shift+Space starts and ends, Escape cancels.
import { $, esc, toast } from '../../core/dom.js';
import { effect } from '../../core/signals.js';
import { current, detail } from '../../core/state.js';
import { dictation, dictationSupported, dictationSettings, sttStatus, start, finish, cancel } from '../../services/dictation.js';
import { readDraft, writeDraft } from '../../services/draft.js';
import { openOptions } from '../options.js';
import { t } from '../../i18n/index.js';

const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Words Whisper should spell right: yours first (⚙ Options), then the usual ones, the project and the session. */
function vocabulary() {
  const d = detail();
  const project = d?.cwd ? d.cwd.split(/[\\/]/).filter(Boolean).pop() : '';
  const mine = dictationSettings().words.split(/[,;\n]+/).map(w => w.trim());
  return [...new Set([...mine, 'commit', 'push', 'merge request', 'worktree', 'Claude', project, d?.title, d?.ticket].filter(Boolean))].join(', ');
}

/** Puts `text` at the cursor of the input of `slug`, or at the end of its draft if another session is displayed. */
function insert(slug, text) {
  if (current() !== slug || !$('#input')) {
    const d = readDraft(slug);
    writeDraft(slug, { ...d, text: d.text ? `${d.text.replace(/\s+$/, '')} ${text}` : text });
    return toast(t('conversation.dictation.toDraft'));
  }
  const z = $('#input');
  const at = z.selectionStart ?? z.value.length, end = z.selectionEnd ?? at;
  const before = z.value.slice(0, at), after = z.value.slice(end);
  const piece = `${before && !/\s$/.test(before) ? ' ' : ''}${text}${after && !/^\s/.test(after) ? ' ' : ''}`;
  z.value = before + piece + after;
  z.focus();
  z.setSelectionRange(before.length, before.length + piece.length);
  z.dispatchEvent(new Event('input', { bubbles: true })); // draft kept, send buttons follow
}

let started = null; // slug the recording belongs to

async function toggle() {
  const s = dictation();
  if (s?.state === 'transcribing') return;
  if (s?.state === 'recording') {
    const slug = started;
    try {
      const text = (await finish(vocabulary())).trim();
      if (text) insert(slug, text); else toast(t('conversation.dictation.nothing'));
    } catch (e) { toast(t('conversation.dictation.error', { message: e.message })); }
    return;
  }
  const st = await sttStatus().catch(() => null);
  if (!st?.installed) { toast(t('conversation.dictation.notInstalled')); return openOptions('general'); }
  started = current();
  try { await start(); } catch (e) { toast(t('conversation.dictation.micError', { message: e.message })); }
}

/** Slot #dictation of the input (rebuilt with the conversation: called again by renderCenter). */
export function renderDictation() {
  const el = $('#dictation');
  if (!el) return;
  if (!dictationSupported() || !detail()?.driven) { el.innerHTML = ''; return; }
  const s = dictation();
  el.innerHTML = !s ? `<button class="btn mic" title="${t('conversation.dictation.start')}">🎤</button>`
    : s.state === 'recording' ? `<span class="rec"><span class="dot"></span>${clock(s.seconds)}<span class="level"><i style="transform:scaleY(${Math.max(0.08, s.level).toFixed(2)})"></i></span>
        <button class="btn" data-act="end" title="${t('conversation.dictation.end')}">■</button><button class="btn" data-act="cancel" title="${t('conversation.dictation.cancel')}">✕</button></span>`
    : `<span class="busy"><span class="spin"></span>${esc(t('conversation.dictation.transcribing', { duration: clock(s.seconds) }))}</span>`;
  el.querySelector('.mic, [data-act="end"]')?.addEventListener('click', toggle);
  el.querySelector('[data-act="cancel"]')?.addEventListener('click', cancel);
}

export function mountDictation() {
  let last = null;
  effect(() => {
    const s = dictation();
    detail();
    // While recording, only the clock and the level change: updated in place (the buttons keep the pointer)
    const rec = $('#dictation .rec');
    if (s?.state === 'recording' && last?.state === 'recording' && rec) {
      rec.firstChild.nextSibling.textContent = clock(s.seconds);
      rec.querySelector('.level i').style.transform = `scaleY(${Math.max(0.08, s.level).toFixed(2)})`;
    } else renderDictation();
    last = s;
  });
  document.addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && e.code === 'Space') { e.preventDefault(); toggle(); return; }
    if (e.key === 'Escape' && dictation()?.state === 'recording') { e.preventDefault(); e.stopImmediatePropagation(); cancel(); }
  }, true);
}
