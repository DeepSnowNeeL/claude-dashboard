// Activity report: dates and labels shared by its components.
import { t, locale } from '../../i18n/index.js';
import { isoWeek } from '../../core/report.js';

/** A 'YYYY-MM-DD' day in the words of the interface language (noon: no time zone moves it to its neighbour). */
export const formatDay = (day, options) => new Date(`${day}T12:00:00`).toLocaleDateString(locale(), options);
export const formatTime = iso => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const range = (from, to) => `${formatDay(from, { weekday: 'short', day: 'numeric', month: 'short' })} → ${formatDay(to, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`;

/** Days of the period shown in the strips: the days off only when something moved on them. */
export const shownDays = (r, counts) => r.days.filter(d => !d.weekend || counts[d.date] > 0);

/** Title and subtitle of a period: `{ label, sub }`. */
export function periodLabel(r) {
  const { period, today } = r;
  if (period.kind === 'day') {
    const gap = Math.round((Date.parse(today) - Date.parse(period.from)) / 86400_000);
    return { label: capital(formatDay(period.from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })), sub: gap === 0 ? t('report.period.today') : gap === 1 ? t('report.period.yesterday') : '' };
  }
  const running = r.current ? ` · ${t('report.period.running')}` : '';
  if (period.kind === 'week') {
    const label = r.weekStart === 1 ? t('report.period.week', { n: isoWeek(period.from) }) : t('report.period.weekOf', { date: formatDay(period.from, { day: 'numeric', month: 'long' }) });
    return { label, sub: `${range(period.from, period.to)}${running}` };
  }
  // Sprint: where today stands among its working days
  const working = r.days.filter(d => !d.weekend);
  const position = r.current ? ` · ${t('report.period.sprintDay', { n: working.filter(d => !d.future).length, total: working.length })}` : '';
  return { label: t('report.period.sprint', { n: period.number }), sub: `${range(period.from, period.to)}${position}` };
}
