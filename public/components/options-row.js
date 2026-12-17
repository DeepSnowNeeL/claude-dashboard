// Building blocks of the ⚙ Options pages: a setting row (label and help on the left, control on the right), a
// segmented choice for short lists, an on / off switch. Shared by options.js, speech-options.js and the tracker page.
import { esc } from '../core/dom.js';
import { t } from '../i18n/index.js';

/**
 * One setting. `scope` ('browser' | 'device' | 'pc') says where it is kept when a page mixes both; `help` may hold
 * HTML (texts of the dictionaries); `control` is the HTML of the control; `wide`: the control goes under the label.
 */
export const optRow = ({ label, help = '', scope, control = '', wide = false, id = '' }) =>
  `<div class="opt-row${wide ? ' wide' : ''}"${id ? ` id="${id}"` : ''}>
    <div class="opt-l"><b>${esc(label)}${scope ? ` <span class="opt-scope">${t(`options.scope.${scope}`)}</span>` : ''}</b>${help ? `<span>${help}</span>` : ''}</div>
    <div class="opt-c">${control}</div>
  </div>`;

/** Title of a group of rows within a page. */
export const optCluster = title => `<h5 class="opt-cluster-title">${esc(title)}</h5>`;

export const selectOf = (id, choices, value, attrs = '') =>
  `<select id="${id}" ${attrs}>${choices.map(([v, lbl]) => `<option value="${esc(v)}" ${String(value) === String(v) ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}</select>`;

/** A few choices side by side, the current one marked. */
export const segmented = (id, choices, value) =>
  `<div class="opt-seg" id="${id}" role="radiogroup">${choices.map(([v, lbl]) => `<button type="button" role="radio" data-v="${esc(v)}" aria-checked="${String(v) === String(value)}" class="${String(v) === String(value) ? 'on' : ''}">${esc(lbl)}</button>`).join('')}</div>`;
export function bindSegmented(el, onChange) {
  el.onclick = e => {
    const b = e.target.closest('[data-v]');
    if (!b || b.classList.contains('on')) return;
    el.querySelectorAll('[data-v]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    onChange(b.dataset.v);
  };
}

/** On / off switch. */
export const toggle = (id, on, disabled = false) =>
  `<button type="button" class="opt-switch${on ? ' on' : ''}" id="${id}" role="switch" aria-checked="${on}" ${disabled ? 'disabled' : ''}></button>`;
export function bindToggle(el, onChange) {
  el.onclick = async () => {
    const on = !el.classList.contains('on');
    el.classList.toggle('on', on);
    el.setAttribute('aria-checked', String(on));
    try { await onChange(on); } catch (err) { el.classList.toggle('on', !on); el.setAttribute('aria-checked', String(!on)); alert(err.message); }
  };
}
