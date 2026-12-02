// Activity report: the sprint settings (length, first day and number of a sprint), shown in ⚙ Options and in the
// window opened by the ⚙ of the report. Saving is PC only (options.json).
import { esc, toast } from '../../core/dom.js';
import { t } from '../../i18n/index.js';
import { SPRINT_LENGTHS, localDay } from '../../core/report.js';
import { reportSettings, saveReportSettings, loadReport } from '../../services/reports.js';

/** The three fields, for the settings `s`; without a first day there are no sprints. */
export const sprintFields = s => `<label>${t('report.settings.length')}
    <select data-sprint="days"><option value="0" ${s.sprintStart ? '' : 'selected'}>${t('report.settings.noSprint')}</option>
      ${SPRINT_LENGTHS.map(d => `<option value="${d}" ${s.sprintStart && s.sprintDays === d ? 'selected' : ''}>${t('report.settings.weeks', { n: d / 7 })}</option>`).join('')}</select></label>
  <div class="rp-sprint-more" ${s.sprintStart ? '' : 'hidden'}>
    <label>${t('report.settings.start')}<input type="date" data-sprint="start" value="${esc(s.sprintStart || localDay())}"></label>
    <label>${t('report.settings.number')}<input type="number" data-sprint="number" min="1" max="9999" value="${esc(s.sprintNumber)}"></label>
  </div>
  <div class="m">${t('report.settings.help')}</div>`;

/** Wires the fields found in `root`: `save({ sprintStart, sprintDays, sprintNumber })` at each change. */
export function bindSprintFields(root, save) {
  const field = k => root.querySelector(`[data-sprint="${k}"]`);
  const changed = () => {
    const days = Number(field('days').value);
    root.querySelector('.rp-sprint-more').hidden = !days;
    save({ sprintStart: days ? field('start').value : '', ...(days ? { sprintDays: days } : {}), sprintNumber: Number(field('number').value) || 1 });
  };
  for (const k of ['days', 'start', 'number']) field(k).addEventListener('change', changed);
}

/** Window of the ⚙ of the report: the sprint settings. */
export function openReportSettings() {
  document.querySelector('.modal-backdrop')?.remove();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal" role="dialog"><button class="close-x" title="${t('report.settings.close')}">×</button>
    <h3>⚙ ${t('report.settings.title')}</h3>${sprintFields(reportSettings() || { sprintStart: '', sprintDays: 14, sprintNumber: 1 })}</div>`;
  const close = () => backdrop.remove();
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
  backdrop.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  backdrop.querySelector('.close-x').onclick = close;
  bindSprintFields(backdrop, async values => {
    try { await saveReportSettings(values); toast(t('report.settings.saved')); loadReport(true); } catch (e) { alert(e.message); }
  });
  document.body.append(backdrop);
}
