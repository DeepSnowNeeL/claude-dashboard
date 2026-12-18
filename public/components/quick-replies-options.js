// ⚙ Options → Quick replies: the buttons under the input (label, text sent; empty text = the label), from every
// device. Rows added, deleted and moved up or down; saved on "Save", back to the defaults on "Reset". Opened from a
// right click on a button (`focus`: its index, or 'new' for a row to fill).
import { esc, toast } from '../core/dom.js';
import { quickReplies } from '../core/state.js';
import { repliesOrDefault, MAX_REPLIES, MAX_LABEL, MAX_TEXT } from '../core/quick-replies.js';
import { saveQuickReplies } from '../services/options.js';
import { t } from '../i18n/index.js';

export function renderQuickRepliesOptions(el, focus) {
  let rows = repliesOrDefault(quickReplies()).map(r => ({ label: r.label, text: r.text || '' }));
  if (focus === 'new' && rows.length < MAX_REPLIES) { rows.push({ label: '', text: '' }); focus = rows.length - 1; }
  const read = () => {
    rows = [...el.querySelectorAll('.qr-row')].map(r => ({ label: r.querySelector('.qr-label').value, text: r.querySelector('.qr-text').value }));
  };
  const paint = () => {
    el.innerHTML = `<p class="opt-note">${t('options.quickReplies.help')}</p>
      <div class="qr-list">
        <div class="qr-head"><span>${t('options.quickReplies.label')}</span><span>${t('options.quickReplies.text')}</span><span></span></div>
        ${rows.map((r, i) => `<div class="qr-row" data-i="${i}">
          <input class="qr-label" maxlength="${MAX_LABEL}" value="${esc(r.label)}" placeholder="${t('options.quickReplies.labelPlaceholder')}">
          <textarea class="qr-text" maxlength="${MAX_TEXT}" rows="${Math.min(4, Math.max(1, Math.ceil(r.text.length / 60)))}" placeholder="${esc(r.label || t('options.quickReplies.textPlaceholder'))}">${esc(r.text)}</textarea>
          <span class="qr-tools">
            <button type="button" class="link" data-up="${i}" title="${t('options.quickReplies.up')}" ${i ? '' : 'disabled'}>↑</button>
            <button type="button" class="link" data-down="${i}" title="${t('options.quickReplies.down')}" ${i < rows.length - 1 ? '' : 'disabled'}>↓</button>
            <button type="button" class="link qr-del" data-del="${i}" title="${t('options.quickReplies.delete')}">🗑</button>
          </span>
        </div>`).join('')}
      </div>
      <div class="qr-foot">
        <button type="button" class="btn" id="qr-add" ${rows.length >= MAX_REPLIES ? 'disabled' : ''}>+ ${t('options.quickReplies.add')}</button>
        <span><button type="button" class="btn" id="qr-reset">${t('options.quickReplies.reset')}</button>
        <button type="button" class="btn on" id="qr-save">${t('options.quickReplies.save')}</button></span>
      </div>`;
    const move = (i, j) => { read(); [rows[i], rows[j]] = [rows[j], rows[i]]; paint(); };
    el.querySelectorAll('[data-up]').forEach(b => b.onclick = () => move(+b.dataset.up, +b.dataset.up - 1));
    el.querySelectorAll('[data-down]').forEach(b => b.onclick = () => move(+b.dataset.down, +b.dataset.down + 1));
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { read(); rows.splice(+b.dataset.del, 1); paint(); });
    el.querySelector('#qr-add').onclick = () => { read(); rows.push({ label: '', text: '' }); paint(); el.querySelector('.qr-row:last-child .qr-label')?.focus(); };
    el.querySelector('#qr-reset').onclick = async () => {
      try { await saveQuickReplies(null); rows = repliesOrDefault(null).map(r => ({ label: r.label, text: '' })); paint(); toast(t('options.saved')); } catch (e) { alert(e.message); }
    };
    el.querySelector('#qr-save').onclick = async () => {
      read();
      try { await saveQuickReplies(rows); toast(t('options.saved')); } catch (e) { alert(e.message); }
    };
  };
  paint();
  const row = el.querySelector(`.qr-row[data-i="${Number(focus)}"]`);
  if (row) {
    row.classList.add('qr-focus');
    row.scrollIntoView({ block: 'center' });
    const field = row.querySelector('.qr-label').value ? row.querySelector('.qr-text') : row.querySelector('.qr-label');
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }
}
