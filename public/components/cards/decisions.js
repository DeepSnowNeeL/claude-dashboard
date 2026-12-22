// Decision cards: a click chooses without sending, the clarification is added to the line; the answer is composed in
// the input area (draft kept by services/draft.js). A decision with `multiple: true` has checkboxes: its line lists
// the checked answers separated by " ; ", then the clarification.
import { $, esc, rich } from '../../core/dom.js';
import { current } from '../../core/state.js';
import { readDraft, writeDraft, splitDraft, joinDraft } from '../../services/draft.js';
import { t } from '../../i18n/index.js';
import { example } from './example.js';

const MULTI_SEP = ' ; ';

function setLine(n, line) {
  const area = $('#input');
  const parts = splitDraft(area.value);
  if (line) parts.lines.set(n, `${n}. ${line.replace(/^\d+\.\s*/, '')}`);
  else parts.lines.delete(n); // "Other" with no text yet, or no box checked: no line
  area.value = joinDraft(parts);
  saveInputDraft();
  document.dispatchEvent(new CustomEvent('input-changed')); // text set by a click: the Send button must come back on (input.js listens)
}
export function saveInputDraft() {
  const b = readDraft(current());
  b.text = $('#input').value;
  writeDraft(current(), b);
  highlight();
}

/** Items of a checkbox decision's line: the answers before the clarification. */
function multiItems(line) {
  let s = (line || '').replace(/^\d+\.\s*/, '');
  const cut = s.indexOf(`. ${t('cards.clarificationPrefix')}`);
  if (cut >= 0) s = s.slice(0, cut);
  return s.split(';').map(x => x.trim()).filter(Boolean);
}

/** Lights up the choice whose answer is in the input area. */
export function highlight() {
  const lines = splitDraft($('#input')?.value || '').lines;
  const answeredBy = (btn, l) => l.startsWith(`${btn.dataset.n}. ${btn.dataset.answer}`);
  document.querySelectorAll('.card.active .btn[data-choice]:not([data-other])').forEach(btn => {
    btn.classList.toggle('on', answeredBy(btn, lines.get(Number(btn.dataset.n)) || ''));
  });
  // "Other": clicked, or a line typed by hand that matches no choice
  document.querySelectorAll('.card.active:not([data-multi]) .btn[data-other]').forEach(btn => {
    const n = Number(btn.dataset.n), l = lines.get(n);
    const byAChoice = l && [...document.querySelectorAll(`.card.active .btn[data-choice][data-n="${n}"]:not([data-other])`)].some(b => answeredBy(b, l));
    btn.classList.toggle('on', othersOpen.has(n) ? !byAChoice : !!l && !byAChoice);
  });
  // Checkbox decisions: a box is checked when its answer is one of the line's items
  document.querySelectorAll('.card.active.dec[data-multi]').forEach(card => {
    const n = Number(card.dataset.n), items = multiItems(lines.get(n));
    const boxes = [...card.querySelectorAll('.btn[data-multi]')];
    boxes.forEach(b => b.classList.toggle('on', items.includes(b.dataset.answer)));
    const explain = t('cards.decisions.explainAnswer');
    const extra = items.some(x => x !== explain && !boxes.some(b => b.dataset.answer === x));
    card.querySelector('.btn[data-other]')?.classList.toggle('on', othersOpen.has(n) || extra);
    card.querySelector('.btn[data-reco]')?.classList.toggle('on', items.length > 0 && !extra && !othersOpen.has(n)
      && boxes.every(b => b.classList.contains('on') === (b.dataset.rec !== undefined)));
  });
}

/** Decision cards: a click chooses without sending, the clarification is added to the line. */
export function decisionCards(decisions, slug, active) {
  return decisions.map((x, i) => {
    const n = i + 1, multi = x.multiple === true;
    const recos = new Set([x.recommendation].flat().filter(v => v != null)); // a label, or several for checkboxes
    const answer = c => esc(String(c.answer).replace(/^\d+\.\s*/, ''));
    const rec = c => (recos.has(c.label) ? `<span class="rec">${t('cards.decisions.recommended')}</span>` : '');
    const choice = c => (multi
      ? `<button class="btn" data-multi data-n="${n}" data-answer="${answer(c)}"${recos.has(c.label) ? ' data-rec' : ''}><span class="tick"></span>${rich(c.label)}${rec(c)}</button>`
      : `<button class="btn" data-choice data-n="${n}" data-answer="${answer(c)}">${rich(c.label)}${rec(c)}</button>`);
    const hasReco = multi && (x.choices || []).some(c => recos.has(c.label));
    return `<div class="card dec ${active ? 'active' : 'past'}" data-n="${n}"${multi ? ' data-multi' : ''}>
    <div class="q">${n}. ${rich(x.question)}${multi ? ` <span class="multi-tag">${t('cards.decisions.multiple')}</span>` : ''}</div>
    ${x.context ? `<div class="m">${rich(x.context)}</div>` : ''}
    ${example(x.example, slug)}
    ${active ? `<div class="choices">
      ${(x.choices || []).map(choice).join('')}
      ${multi ? '<span class="choices-sep"></span>' : ''}
      ${hasReco ? `<button class="btn" data-reco data-n="${n}">${t('cards.decisions.asRecommended')}</button>` : ''}
      <button class="btn" data-choice data-other data-n="${n}" data-answer="">${t('cards.decisions.other')}</button>
      <button class="btn" data-choice data-n="${n}" data-answer="${esc(t('cards.decisions.explainAnswer'))}">${t('cards.decisions.explain')}</button>
    </div>
    <input class="clarification" data-n="${n}" placeholder="${t('cards.clarificationPlaceholder')}">` : ''}
    ${x.explanation ? `<div class="explanation">${rich(x.explanation)}</div>` : ''}
  </div>`;
  }).join('');
}

// Decisions where "Other" is chosen: the clarification field becomes the answer (for checkboxes: one more item)
const othersOpen = new Set();
/** Answer line of a choice: its sentence and the clarification, or for "Other" the written text alone. */
const choiceLine = (b, p) => (b.dataset.other !== undefined ? p : b.dataset.answer + (p ? `. ${t('cards.clarificationPrefix')}${p}` : ''));
/** Line of a checkbox decision: the checked answers, then the clarification (or the "Other" text as one more item). */
function multiLine(card) {
  const n = Number(card.dataset.n), field = card.querySelector('.clarification')?.value.trim() || '';
  const items = [...card.querySelectorAll('.btn.on[data-multi]')].map(b => b.dataset.answer);
  if (othersOpen.has(n)) return [...items, ...(field ? [field] : [])].join(MULTI_SEP);
  return items.length ? items.join(MULTI_SEP) + (field ? `. ${t('cards.clarificationPrefix')}${field}` : '') : '';
}
function setPlaceholder(card, other) {
  const p = card.querySelector('.clarification');
  if (p) p.placeholder = other ? t('cards.decisions.yourAnswer') : t('cards.clarificationPlaceholder');
}
export function attachDecisions(root) {
  // Checkboxes: a box toggles, "As recommended" checks exactly the recommended ones
  root.querySelectorAll('.card.active[data-multi] .btn[data-multi], .card.active[data-multi] .btn[data-reco]').forEach(b => b.addEventListener('click', () => {
    const card = b.closest('.card');
    if (b.dataset.reco !== undefined) {
      card.querySelectorAll('.btn[data-multi]').forEach(x => x.classList.toggle('on', x.dataset.rec !== undefined));
      othersOpen.delete(Number(card.dataset.n));
      setPlaceholder(card, false);
    } else b.classList.toggle('on');
    setLine(Number(card.dataset.n), multiLine(card));
  }));
  root.querySelectorAll('.card.active .btn[data-choice]').forEach(b => b.addEventListener('click', () => {
    const n = Number(b.dataset.n), card = b.closest('.card');
    const p = card.querySelector('.clarification');
    const other = b.dataset.other !== undefined;
    if (other && card.dataset.multi !== undefined) { // "Other" of checkboxes: toggles, its text adds to the boxes
      if (othersOpen.has(n)) othersOpen.delete(n); else othersOpen.add(n);
      setPlaceholder(card, othersOpen.has(n));
      setLine(n, multiLine(card));
      p?.focus();
      return;
    }
    if (other) othersOpen.add(n); else othersOpen.delete(n);
    setPlaceholder(card, other);
    setLine(n, choiceLine(b, p?.value.trim() || ''));
    p?.focus();
  }));
  root.querySelectorAll('.card.active .clarification').forEach(p => p.addEventListener('input', () => {
    const n = Number(p.dataset.n), card = p.closest('.card');
    if (card.dataset.multi !== undefined && (othersOpen.has(n) || card.querySelector('.btn.on[data-multi]'))) { setLine(n, multiLine(card)); return; }
    const other = othersOpen.has(n) && root.querySelector(`.btn[data-other][data-n="${n}"]`);
    const chosen = other || root.querySelector(`.btn.on[data-choice][data-n="${n}"]:not([data-other])`)
      || [...root.querySelectorAll(`.btn[data-choice][data-n="${n}"]:not([data-other])`)].find(b => (splitDraft($('#input').value).lines.get(n) || '').startsWith(`${n}. ${b.dataset.answer}`));
    if (chosen) setLine(n, choiceLine(chosen, p.value.trim()));
  }));
}
