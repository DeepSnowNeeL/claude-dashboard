// Activity report: the period (navigation, figures) and, for a week or a sprint, the strip of its days: how many
// subjects moved on each, a click keeps the subjects of that day.
import { esc } from '../../core/dom.js';
import { effect } from '../../core/signals.js';
import { t } from '../../i18n/index.js';
import { figures, neighbourDate, weekday } from '../../core/report.js';
import { report, mrStates, pickedDays, filteredSubjects, go } from '../../services/reports.js';
import { formatDay, periodLabel, shownDays } from './format.js';

export function mountPeriod(el) {
  effect(() => {
    const r = report();
    if (!r?.period) { el.innerHTML = ''; return; }
    const { period } = r, subjects = filteredSubjects(), picked = pickedDays();
    const { label, sub } = periodLabel(r);
    const f = figures(subjects, mrStates());
    const figure = (n, text, tone = '') => `<div class="rp-figure ${tone}"><b>${n}</b><span>${esc(text)}</span></div>`;
    const counts = Object.fromEntries(r.days.map(d => [d.date, subjects.filter(s => s.days.includes(d.date)).length]));
    const days = period.kind === 'day' ? [] : shownDays(r, counts);
    const cell = (d, i) => {
      const n = counts[d.date], idle = !n;
      const state = d.future ? 'next' : idle ? 'off' : '';
      const text = d.future ? '' : idle ? t('report.days.nothing') : t('report.days.subjects', { n });
      return `<button class="rp-day ${state} ${d.today ? 'today' : ''} ${picked.includes(d.date) ? 'sel' : ''} ${i && weekday(d.date) === r.weekStart ? 'gap' : ''}" data-day="${d.date}" ${idle ? 'disabled' : ''}>
        <span>${esc(formatDay(d.date, { weekday: 'short', day: 'numeric' }))}</span><b>${esc(text)}</b>${n ? `<em style="height:${Math.min(n * 5, 30)}px"></em>` : ''}</button>`;
    };
    el.innerHTML = `<div class="rp-period">
        <button class="rp-nav" data-dir="-1" title="${t('report.period.previous')}">←</button>
        <button class="rp-nav" data-dir="1" title="${t('report.period.next')}" ${period.to >= r.today ? 'disabled' : ''}>→</button>
        <span class="rp-label">${esc(label)}</span><span class="rp-sub">${esc(sub)}</span>
        <span class="rp-grow"></span>
        ${r.current ? '' : `<button class="btn" data-now>${t(`report.period.now.${period.kind}`)}</button>`}
      </div>
      <div class="rp-figures">
        ${figure(f.subjects, t('report.figures.subjects', { n: f.subjects }))}${figure(f.done, t('report.figures.done', { n: f.done }), 'green')}
        ${figure(f.wip, t('report.figures.wip'))}${f.blocked ? figure(f.blocked, t('report.figures.blocked', { n: f.blocked }), 'red') : ''}
        ${figure(f.mrs, f.merged ? t('report.figures.mrsMerged', { n: f.merged }) : t('report.figures.mrs'))}${figure(f.sessions, t('report.figures.sessions', { n: f.sessions }))}
      </div>
      ${days.length ? `<div class="rp-days">${days.map(cell).join('')}</div>` : ''}
      ${picked.length ? `<div class="rp-dayfilter"><span>${esc(t('report.days.picked', { days: picked.map(d => formatDay(d, { weekday: 'short', day: 'numeric' })).join(', ') }))}</span>
        ${picked.length === 1 ? `<a href="#day/${picked[0]}">${t('report.days.openDay')} →</a>` : ''}<button class="btn" data-clear>✕ ${t('report.days.showAll')}</button></div>` : ''}`;
  });
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    const r = report();
    if (!b || !r?.period) return;
    if (b.dataset.dir) go(r.period.kind, neighbourDate(r.period, Number(b.dataset.dir)));
    else if ('now' in b.dataset) go(r.period.kind, r.today);
    else if ('clear' in b.dataset) pickedDays.set([]);
    else if (b.dataset.day) pickedDays.set(pickedDays().includes(b.dataset.day) ? pickedDays().filter(d => d !== b.dataset.day) : [...pickedDays(), b.dataset.day].sort());
  });
}
