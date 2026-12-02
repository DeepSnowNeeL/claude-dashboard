// Activity report: the bar at the top of the window (period kind, project group and project filter, settings).
import { esc } from '../../core/dom.js';
import { effect } from '../../core/signals.js';
import { t } from '../../i18n/index.js';
import { view, report, filter, setFilter, go, reportSettings } from '../../services/reports.js';
import { openReportSettings } from './settings.js';

export function mountToolbar(el) {
  effect(() => {
    const r = report(), f = filter(), settings = reportSettings();
    const kind = r?.period?.kind || view().kind;
    const kinds = ['day', 'week', ...(settings?.sprintStart ? ['sprint'] : [])];
    const groups = r?.groups || [], projects = r?.projects || [];
    const ungrouped = groups.length && (r?.subjects || []).some(s => !s.group);
    const pill = (id, label, color) => `<button class="rp-pill ${f.group === id ? 'on' : ''}" data-group="${esc(id)}">${color ? `<i style="background:${esc(color)}"></i>` : ''}${esc(label)}</button>`;
    el.innerHTML = `<h1>📊 ${t('report.title')}</h1>
      <div class="rp-seg">${kinds.map(k => `<button class="${k === kind ? 'on' : ''}" data-kind="${k}">${t(`report.kinds.${k}`)}</button>`).join('')}</div>
      ${groups.length ? `<div class="rp-filter"><span class="m">${t('report.filter.groups')}</span>${pill('', t('report.filter.all'))}${groups.map(g => pill(g.id, g.name, g.color)).join('')}${ungrouped ? pill('-', t('report.filter.noGroup')) : ''}</div>` : ''}
      ${projects.length > 1 ? `<select class="rp-project" title="${t('report.filter.projects')}"><option value="">${t('report.filter.allProjects')}</option>${projects.map(p => `<option value="${esc(p.id)}" ${f.project === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''}
      <span class="rp-grow"></span>
      <button class="btn" data-settings title="${t('report.settings.title')}">⚙</button>`;
  });
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.kind) go(b.dataset.kind, view().date);
    else if (b.dataset.group !== undefined) setFilter({ group: b.dataset.group });
    else if ('settings' in b.dataset) openReportSettings();
  });
  el.addEventListener('change', e => { if (e.target.matches('.rp-project')) setFilter({ project: e.target.value }); });
}
