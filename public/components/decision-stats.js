// 📊 Statistics tab of the 🏆 window: answer lines to decision cards per day and per project (GET /api/stats/decisions).
// Spec: docs/specs/2026-12-03-decision-stats.md. The engine gives the raw days, the period is computed here.
import { esc } from '../core/dom.js';
import { read, write } from '../core/storage.js';
import { t, locale } from '../i18n/index.js';

export const PERIODS = [7, 30, 90, 0]; // 0: all
const PALETTE = ['#3b82f6', '#f59e0b', '#10b981', '#a855f7', '#ef4444', '#06b6d4', '#84cc16', '#ec4899'];
const OTHERS = '#71717a', MAX_SERIES = 7;
const number = n => Number(n || 0).toLocaleString(locale(), { maximumFractionDigits: 1 });
export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };

export const statsPeriod = () => { const p = Number(read('dash-stats-period', 30)); return PERIODS.includes(p) ? p : 30; };
export const setStatsPeriod = p => write('dash-stats-period', p);

/** Consecutive days of the period, the oldest first (all: since the first counted day). */
export function periodDays(stats, period, today) {
  let start;
  if (period) { start = new Date(today); start.setDate(start.getDate() - period + 1); } else {
    const first = Object.keys(stats.days).sort()[0];
    start = first ? fromKey(first) : new Date(today);
  }
  const out = [];
  for (const d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) out.push(dayKey(d));
  return out;
}

/**
 * Figures of the tab.
 * @param {object} stats metrics.json as given by the engine
 * @param {object[]} treeProjects `projects` signal (name, color of the tree)
 */
export function aggregate(stats, treeProjects, period, today = new Date(), project = '') {
  const own = project ? { days: Object.fromEntries(Object.entries(stats.days).filter(([, p]) => p[project])) } : stats;
  const days = periodDays(own, period, today), todayKey = dayKey(today);
  const meta = new Map(treeProjects.map(p => [p.id, p]));
  const perProject = new Map();
  let total = 0, follows = 0, periodTotal = 0, periodFollows = 0;
  const of = id => {
    if (!perProject.has(id)) {
      const p = meta.get(id), dir = stats.projects[id] || id;
      perProject.set(id, { id, name: p?.name || dir.split(/[\\/]/).filter(Boolean).pop() || dir, color: p?.color || null, today: 0, period: 0, total: 0 });
    }
    return perProject.get(id);
  };
  const inPeriod = new Set(days);
  for (const [day, byProject] of Object.entries(stats.days)) {
    for (const [id, c] of Object.entries(byProject)) {
      if (project && id !== project) continue;
      const p = of(id);
      p.total += c.n; total += c.n; follows += c.follows;
      if (inPeriod.has(day)) { p.period += c.n; periodTotal += c.n; periodFollows += c.follows; }
      if (day === todayKey) p.today += c.n;
    }
  }
  // Series of the chart: the busiest projects of the period, the rest together
  const sorted = [...perProject.values()].sort((a, b) => b.period - a.period || b.total - a.total);
  const used = new Set();
  const series = sorted.filter(p => p.period).slice(0, MAX_SERIES).map(p => {
    const color = p.color || PALETTE.find(c => !used.has(c)) || OTHERS;
    used.add(color);
    p.color = color;
    return { ids: [p.id], name: p.name, color };
  });
  for (const p of sorted) if (!p.color) p.color = OTHERS;
  const rest = sorted.filter(p => p.period && !series.some(s => s.ids[0] === p.id));
  if (rest.length) series.push({ ids: rest.map(p => p.id), name: t('achievementsUi.stats.others', { n: rest.length }), color: OTHERS });
  const bars = days.map(day => ({ day, values: series.map(s => s.ids.reduce((a, id) => a + (stats.days[day]?.[id]?.n || 0), 0)) }));
  const worked = bars.filter(b => b.values.some(Boolean)).length;
  const first = Object.keys(own.days).sort()[0] || null;
  return {
    total, today: sorted.reduce((a, p) => a + p.today, 0), first,
    average: worked ? periodTotal / worked : 0, followed: periodTotal ? periodFollows / periodTotal : null,
    series, bars, projects: sorted.filter(p => p.total),
  };
}

function chart(a) {
  const W = 800, H = 190, L = 28, B = 20, T = 6;
  const max = Math.max(1, ...a.bars.map(b => b.values.reduce((x, y) => x + y, 0)));
  const step = max <= 10 ? 2 : max <= 50 ? 10 : Math.ceil(max / 50) * 10;
  const top = Math.ceil(max / step) * step, bw = (W - L) / a.bars.length, gap = bw > 6 ? 2 : 0;
  const y = v => H - B - (v / top) * (H - B - T);
  let s = '';
  for (let g = 0; g <= top; g += step) s += `<line x1="${L}" x2="${W}" y1="${y(g)}" y2="${y(g)}" class="grid"/><text x="${L - 5}" y="${y(g) + 3}" text-anchor="end">${g}</text>`;
  const labelEvery = Math.max(1, Math.ceil(a.bars.length / 8)), years = a.bars.length && a.bars[0].day.slice(0, 4) !== a.bars.at(-1).day.slice(0, 4);
  a.bars.forEach((b, i) => {
    let base = 0;
    const x = L + i * bw + gap;
    b.values.forEach((v, j) => {
      if (!v) return;
      s += `<rect x="${x}" y="${y(base + v)}" width="${Math.max(bw - 2 * gap, 1)}" height="${Math.max(y(base) - y(base + v) - (gap ? 1 : 0), 1)}" rx="${gap ? 2 : 0}" fill="${esc(a.series[j].color)}"/>`;
      base += v;
    });
    s += `<rect data-i="${i}" x="${L + i * bw}" y="0" width="${bw}" height="${H - B}" fill="transparent"/>`;
    if ((a.bars.length - 1 - i) % labelEvery === 0) {
      const d = fromKey(b.day);
      const last = i === a.bars.length - 1; // aligned on the right edge, otherwise it is cut
      s += `<text x="${last ? W : x + bw / 2 - gap}" y="${H - 5}" text-anchor="${last ? 'end' : 'middle'}">${d.toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', ...(years ? { year: '2-digit' } : {}) })}</text>`;
    }
  });
  return `<svg class="stats-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${s}</svg>`;
}

function trend(a, p) {
  const values = a.bars.map(b => b.values[a.series.findIndex(s => s.ids.includes(p.id))] || 0);
  const series = a.series.find(s => s.ids.length === 1 && s.ids[0] === p.id);
  if (!series) return '';
  const max = Math.max(1, ...values), w = 120 / Math.max(1, values.length - 1);
  return `<svg width="120" height="20"><polyline points="${values.map((v, i) => `${(i * w).toFixed(1)},${(18 - (v / max) * 16).toFixed(1)}`).join(' ')}" fill="none" stroke="${esc(p.color)}" stroke-width="1.5"/></svg>`;
}

/** HTML of the tab (in place of the grid of achievements). */
export function statsView(stats, treeProjects, period, project = '') {
  if (!stats) return `<div class="stats-view"><div class="m">${t('achievementsUi.stats.loading')}</div></div>`;
  const a = aggregate(stats, treeProjects, period, new Date(), project);
  if (!a.total) return `<div class="stats-view"><div class="m">${stats.backfilledBefore ? t('achievementsUi.stats.empty') : t('achievementsUi.stats.rebuilding')}</div></div>`;
  const since = a.first ? fromKey(a.first).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const periodLabel = period ? t('achievementsUi.stats.lastDays', { n: period }) : t('achievementsUi.stats.allTime');
  return `<div class="stats-view">
    <div class="stats-tiles">
      <div class="stats-tile"><b>${number(a.total)}</b><span>${t('achievementsUi.stats.total', { date: esc(since) })}</span></div>
      <div class="stats-tile"><b>${number(a.today)}</b><span>${t('achievementsUi.stats.today')}</span></div>
      <div class="stats-tile"><b>${number(a.average)}</b><span>${t('achievementsUi.stats.average', { period: periodLabel })}</span></div>
      <div class="stats-tile"><b>${a.followed == null ? '-' : `${Math.round(a.followed * 100)} %`}</b><span>${t('achievementsUi.stats.followed')}</span></div>
    </div>
    <div class="stats-panel"><h4><span>${t('achievementsUi.stats.perDay')}</span><span>${periodLabel}</span></h4>
      ${chart(a)}
      <div class="stats-legend">${a.series.map(s => `<span><i style="background:${esc(s.color)}"></i>${esc(s.name)}</span>`).join('')}</div>
      <div class="stats-tip" hidden></div>
    </div>
    <div class="stats-panel"><h4><span>${t('achievementsUi.stats.perProject')}</span></h4>
      <table class="stats-table"><thead><tr><th>${t('achievementsUi.stats.project')}</th><th class="n">${t('achievementsUi.stats.today')}</th><th class="n">${periodLabel}</th><th class="n">${t('achievementsUi.stats.totalShort')}</th><th>${t('achievementsUi.stats.trend')}</th></tr></thead>
      <tbody>${a.projects.map(p => `<tr><td><i class="stats-dot" style="background:${esc(p.color)}"></i>${esc(p.name)}</td><td class="n">${number(p.today)}</td><td class="n">${number(p.period)}</td><td class="n">${number(p.total)}</td><td>${trend(a, p)}</td></tr>`).join('')}</tbody></table>
    </div>
  </div>`;
}

/** Hover on a bar: detail of the day. */
export function bindStatsTooltip(root, stats, treeProjects, period, project = '') {
  const svg = root.querySelector('.stats-chart'), tip = root.querySelector('.stats-tip');
  if (!svg || !tip) return;
  const a = aggregate(stats, treeProjects, period, new Date(), project);
  svg.addEventListener('mousemove', e => {
    const i = e.target.dataset?.i;
    if (i == null) { tip.hidden = true; return; }
    const b = a.bars[i], sum = b.values.reduce((x, y) => x + y, 0);
    tip.innerHTML = `<b>${t('achievementsUi.stats.dayTotal', { date: esc(fromKey(b.day).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', ...(a.bars[0].day.slice(0, 4) !== a.bars.at(-1).day.slice(0, 4) ? { year: 'numeric' } : {}) })), n: number(sum) })}</b>`
      + b.values.map((v, j) => (v ? `<div><i class="stats-dot" style="background:${esc(a.series[j].color)}"></i>${esc(a.series[j].name)} ${number(v)}</div>` : '')).join('');
    tip.hidden = false;
    const box = svg.parentElement.getBoundingClientRect(), r = e.target.getBoundingClientRect();
    const left = r.right - box.left + 8;
    tip.style.left = `${left + tip.offsetWidth > box.width ? r.left - box.left - tip.offsetWidth - 8 : left}px`;
  });
  svg.addEventListener('mouseleave', () => { tip.hidden = true; });
}
