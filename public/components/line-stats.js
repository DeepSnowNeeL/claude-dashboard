// 📝 Lines of code view of the 📊 Statistics tab (GET /api/stats/lines): lines added / deleted per day from the git
// commits, me / the others / compared, and the share of today's code written or modified in the period (git blame).
import { esc } from '../core/dom.js';
import { read, write } from '../core/storage.js';
import { t, locale } from '../i18n/index.js';
import { dayKey, fromKey, periodDays } from './decision-stats.js';

export const WHO = ['me', 'others', 'all', 'cmp'];
export const statsWho = () => { const w = read('dash-stats-who', 'me'); return WHO.includes(w) ? w : 'me'; };
export const setStatsWho = w => write('dash-stats-who', w);

const ADD = '#22c55e', DEL = '#ef4444', ME = '#3b82f6', OTHER = '#71717a';
const number = n => Math.round(Number(n || 0)).toLocaleString(locale());
/** Lines of today's code last changed in the period, for me, the others or everyone. */
const codeOf = (x, who) => (who === 'all' ? x.code[0] + x.code[1] : x.code[who === 'me' ? 0 : 1]);
/** Adds `all` (me + the others) to a sum. */
const withAll = x => Object.assign(x, { all: x.me.map((v, i) => v + x.others[i]) });
const percent = (n, total) => (total ? `${(100 * n / total).toLocaleString(locale(), { maximumFractionDigits: n && 100 * n / total < 1 ? 1 : 0 })} %` : '-');

/** Chart buckets: one per day up to 120 days, then per week, beyond two years per month. */
function buckets(days) {
  if (days.length <= 120) return days.map(d => ({ key: d, days: [d] }));
  const out = new Map(), monthly = days.length > 730;
  for (const d of days) {
    const date = fromKey(d);
    if (!monthly) date.setDate(date.getDate() - ((date.getDay() + 6) % 7)); // Monday of the week
    const key = monthly ? d.slice(0, 7) : dayKey(date);
    if (!out.has(key)) out.set(key, { key, days: [], month: monthly });
    out.get(key).days.push(d);
  }
  return [...out.values()];
}

/** Figures of the view, for one period, all the projects or one (`project`: its id). */
export function aggregateLines(stats, treeProjects, period, today = new Date(), project = '') {
  const keep = id => !project || id === project;
  const first = Object.keys(stats.days).filter(d => !project || stats.days[d][project]).sort()[0]; // "all": from the project's first commit
  const days = periodDays({ days: first ? { [first]: 1 } : {} }, period, today), inPeriod = new Set(days);
  const meta = new Map(treeProjects.map(p => [p.id, p]));
  const sum = () => ({ me: [0, 0, 0], others: [0, 0, 0], code: [0, 0] });
  const total = sum(), perProject = new Map();
  const of = id => {
    if (!perProject.has(id)) {
      const p = meta.get(id), dir = stats.projects[id] || id;
      perProject.set(id, { id, name: p?.name || dir.split(/[\\/]/).filter(Boolean).pop() || dir, color: p?.color || OTHER, lines: stats.code[id]?.lines || 0, ...sum() });
    }
    return perProject.get(id);
  };
  const perDay = new Map();
  for (const day of days) {
    const row = sum();
    for (const [id, v] of Object.entries(stats.days[day] || {})) {
      if (!keep(id)) continue;
      const p = of(id);
      for (let i = 0; i < 3; i++) { p.me[i] += v[i]; p.others[i] += v[i + 3]; row.me[i] += v[i]; row.others[i] += v[i + 3]; total.me[i] += v[i]; total.others[i] += v[i + 3]; }
    }
    perDay.set(day, row);
  }
  let lines = 0;
  for (const [id, c] of Object.entries(stats.code)) {
    if (!keep(id)) continue;
    const p = of(id);
    lines += c.lines;
    for (const [day, [m, o]] of Object.entries(c.days)) if (inPeriod.has(day)) { p.code[0] += m; p.code[1] += o; total.code[0] += m; total.code[1] += o; }
  }
  const bars = buckets(days).map(b => {
    const r = sum();
    for (const d of b.days) for (const k of ['me', 'others']) for (let i = 0; i < 3; i++) r[k][i] += perDay.get(d)[k][i];
    return withAll({ ...b, ...r });
  });
  withAll(total);
  for (const p of perProject.values()) withAll(p);
  const active = p => p.me[0] + p.me[1] + p.others[0] + p.others[1] + p.code[0] + p.code[1];
  return { total, lines, bars, projects: [...perProject.values()].filter(active).sort((a, b) => active(b) - active(a)) };
}

function tiles(a, who) {
  const tile = (v, label, color = '') => `<div class="stats-tile"><b ${color ? `style="color:${color}"` : ''}>${v}</b><span>${label}</span></div>`;
  if (who === 'cmp') {
    const me = a.total.me[0] + a.total.me[1], ot = a.total.others[0] + a.total.others[1];
    return tile(`${percent(a.total.code[0], a.lines)} / ${percent(a.total.code[1], a.lines)}`, t('achievementsUi.lines.codeCompared'))
      + tile(number(me), t('achievementsUi.lines.touchedByMe'), ME)
      + tile(number(ot), t('achievementsUi.lines.touchedByOthers'), OTHER)
      + tile(percent(me, me + ot), t('achievementsUi.lines.myShare'));
  }
  const v = a.total[who];
  return tile(`+${number(v[0])}`, t('achievementsUi.lines.added'), ADD)
    + tile(`−${number(v[1])}`, t('achievementsUi.lines.deleted'), DEL)
    + tile(percent(codeOf(a.total, who), a.lines), t('achievementsUi.lines.code', { n: number(a.lines) }))
    + tile(number(v[2]), t('achievementsUi.lines.commits'));
}

/** The bars cover more than one calendar year: the dates say their year. */
const severalYears = bars => bars.length > 0 && bars[0].key.slice(0, 4) !== bars[bars.length - 1].key.slice(0, 4);
function label(b, years) {
  const d = fromKey(b.month ? `${b.key}-01` : b.key);
  return b.month ? d.toLocaleDateString(locale(), { month: 'short', year: '2-digit' }) : d.toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', ...(years ? { year: '2-digit' } : {}) });
}
const step = max => { const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw || 1)); return [1, 2, 5, 10].map(x => x * p).find(x => x >= raw) || p; };

function chart(a, who) {
  const W = 800, H = 210, L = 46, B = 20, T = 6, n = a.bars.length, bw = (W - L) / n, gap = bw > 6 ? 2 : 0;
  const s = [];
  const labelEvery = Math.max(1, Math.ceil(n / 8)), years = severalYears(a.bars);
  a.bars.forEach((b, i) => {
    // The last label is aligned on the right edge, otherwise it is cut
    if ((n - 1 - i) % labelEvery === 0) s.push(i === n - 1 ? `<text x="${W}" y="${H - 5}" text-anchor="end">${esc(label(b, years))}</text>` : `<text x="${L + i * bw + bw / 2}" y="${H - 5}" text-anchor="middle">${esc(label(b, years))}</text>`);
  });
  if (who === 'cmp') {
    const max = Math.max(1, ...a.bars.map(b => Math.max(b.me[0] + b.me[1], b.others[0] + b.others[1])));
    const st = step(max), top = Math.ceil(max / st) * st, y = v => H - B - (v / top) * (H - B - T);
    for (let g = 0; g <= top; g += st) s.unshift(`<line x1="${L}" x2="${W}" y1="${y(g)}" y2="${y(g)}" class="grid"/><text x="${L - 5}" y="${y(g) + 3}" text-anchor="end">${number(g)}</text>`);
    a.bars.forEach((b, i) => {
      const half = Math.max((bw - 2 * gap) / 2, 0.5), x = L + i * bw + gap;
      for (const [k, v, c] of [[0, b.me[0] + b.me[1], ME], [1, b.others[0] + b.others[1], OTHER]]) if (v) s.push(`<rect x="${x + k * half}" y="${y(v)}" width="${Math.max(half - (gap ? 1 : 0), 0.5)}" height="${Math.max(y(0) - y(v), 1)}" rx="${gap ? 2 : 0}" fill="${c}"/>`);
      s.push(`<rect data-i="${i}" x="${L + i * bw}" y="0" width="${bw}" height="${H - B}" fill="transparent"/>`);
    });
  } else {
    const up = Math.max(1, ...a.bars.map(b => b[who][0])), down = Math.max(0, ...a.bars.map(b => b[who][1]));
    const scale = (H - B - T) / (up + down || 1), mid = T + up * scale, st = step(Math.max(up, down));
    for (let g = st; g <= up; g += st) s.unshift(`<line x1="${L}" x2="${W}" y1="${mid - g * scale}" y2="${mid - g * scale}" class="grid"/><text x="${L - 5}" y="${mid - g * scale + 3}" text-anchor="end">+${number(g)}</text>`);
    for (let g = st; g <= down; g += st) s.unshift(`<line x1="${L}" x2="${W}" y1="${mid + g * scale}" y2="${mid + g * scale}" class="grid"/><text x="${L - 5}" y="${mid + g * scale + 3}" text-anchor="end">−${number(g)}</text>`);
    s.push(`<line x1="${L}" x2="${W}" y1="${mid}" y2="${mid}" class="axis"/>`);
    a.bars.forEach((b, i) => {
      const x = L + i * bw + gap, w = Math.max(bw - 2 * gap, 1), [add, del] = b[who];
      if (add) s.push(`<rect x="${x}" y="${mid - add * scale}" width="${w}" height="${Math.max(add * scale, 1)}" rx="${gap ? 2 : 0}" fill="${ADD}"/>`);
      if (del) s.push(`<rect x="${x}" y="${mid}" width="${w}" height="${Math.max(del * scale, 1)}" rx="${gap ? 2 : 0}" fill="${DEL}"/>`);
      s.push(`<rect data-i="${i}" x="${L + i * bw}" y="0" width="${bw}" height="${H - B}" fill="transparent"/>`);
    });
  }
  return `<svg class="stats-chart lines" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${s.join('')}</svg>`;
}

function table(a, who) {
  const dot = p => `<i class="stats-dot" style="background:${esc(p.color)}"></i>${esc(p.name)}`;
  const split = parts => `<div class="stats-split">${parts.map(([v, c]) => `<i style="flex:${v};background:${c}"></i>`).join('')}</div>`;
  if (who === 'cmp') {
    return `<thead><tr><th>${t('achievementsUi.stats.project')}</th><th class="n">${t('achievementsUi.lines.me')}</th><th class="n">${t('achievementsUi.lines.others')}</th><th class="n">${t('achievementsUi.lines.codeCompareHeader')}</th><th>${t('achievementsUi.lines.myShare')}</th></tr></thead><tbody>`
      + a.projects.map(p => {
        const me = p.me[0] + p.me[1], ot = p.others[0] + p.others[1];
        return `<tr><td>${dot(p)}</td><td class="n"><span class="add">+${number(p.me[0])}</span> <span class="del">−${number(p.me[1])}</span></td><td class="n"><span class="add">+${number(p.others[0])}</span> <span class="del">−${number(p.others[1])}</span></td>`
          + `<td class="n">${percent(p.code[0], p.lines)} / ${percent(p.code[1], p.lines)} / ${percent(p.code[0] + p.code[1], p.lines)}</td><td>${me + ot ? `${split([[me, ME], [ot, OTHER]])} ${percent(me, me + ot)}` : ''}</td></tr>`;
      }).join('') + '</tbody>';
  }
  return `<thead><tr><th>${t('achievementsUi.stats.project')}</th><th class="n">${t('achievementsUi.lines.addedShort')}</th><th class="n">${t('achievementsUi.lines.deletedShort')}</th><th class="n">${t('achievementsUi.lines.codeShort')}</th><th class="n">${t('achievementsUi.lines.commits')}</th><th>${t('achievementsUi.lines.split')}</th></tr></thead><tbody>`
    + a.projects.filter(p => p[who][2] || codeOf(p, who)).map(p => `<tr><td>${dot(p)}</td><td class="n add">+${number(p[who][0])}</td><td class="n del">−${number(p[who][1])}</td><td class="n">${percent(codeOf(p, who), p.lines)}</td><td class="n">${number(p[who][2])}</td><td>${p[who][0] + p[who][1] ? split([[p[who][0], ADD], [p[who][1], DEL]]) : ''}</td></tr>`).join('') + '</tbody>';
}

/** Reading in progress: one line per project being read. */
function computing(stats) {
  const l = Object.entries(stats.computing || {}).map(([id, c]) => {
    const name = (stats.projects[id] || id).split(/[\\/]/).filter(Boolean).pop();
    return t(`achievementsUi.lines.step.${c.step}`, { name: esc(name), done: number(c.done), total: number(c.total) });
  });
  return stats.running ? `<div class="stats-computing">⏳ ${l.join(' · ') || t('achievementsUi.lines.reading')}</div>` : '';
}

/** Me / the others / compare, on the line of the decisions / lines switch. */
export const whoSwitch = who => `<span class="stats-periods">${WHO.map(w => `<button class="${w === who ? 'sel' : ''}" data-who="${w}">${t(`achievementsUi.lines.who.${w}`)}</button>`).join('')}</span>`;

/** HTML of the view. */
export function linesView(stats, treeProjects, period, who, project = '') {
  if (!stats) return `<div class="m">${t('achievementsUi.stats.loading')}</div>`;
  const a = aggregateLines(stats, treeProjects, period, new Date(), project);
  const periodLabel = period ? t('achievementsUi.stats.lastDays', { n: period }) : t('achievementsUi.stats.allTime');
  const legend = who === 'cmp' ? [[ME, t('achievementsUi.lines.me')], [OTHER, t('achievementsUi.lines.others')]] : [[ADD, t('achievementsUi.lines.addedShort')], [DEL, t('achievementsUi.lines.deletedShort')]];
  return `${computing(stats)}
    <div class="stats-tiles">${tiles(a, who)}</div>
    <div class="stats-panel"><h4><span>${t(`achievementsUi.lines.chart.${who}`)}</span><span>${periodLabel}</span></h4>
      ${chart(a, who)}
      <div class="stats-legend">${legend.map(([c, l]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}</div>
      <div class="stats-tip" hidden></div>
    </div>
    <div class="stats-panel"><h4><span>${t('achievementsUi.stats.perProject')}</span><span>${t('achievementsUi.lines.codeNote')}</span></h4>
      <table class="stats-table">${table(a, who)}</table>
    </div>`;
}

/** Hover on a bar: detail of the day (or week, month). */
export function bindLinesTooltip(root, stats, treeProjects, period, who, project = '') {
  const svg = root.querySelector('.stats-chart.lines'), tip = root.querySelector('.stats-tip');
  if (!svg || !tip) return;
  const a = aggregateLines(stats, treeProjects, period, new Date(), project);
  svg.addEventListener('mousemove', e => {
    const b = a.bars[e.target.dataset?.i];
    if (!b) { tip.hidden = true; return; }
    const d = fromKey(b.month ? `${b.key}-01` : b.key), year = severalYears(a.bars) ? { year: 'numeric' } : {};
    const title = b.month ? d.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
      : b.days.length > 1 ? t('achievementsUi.lines.weekOf', { date: d.toLocaleDateString(locale(), { day: 'numeric', month: 'long', ...year }) })
        : d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', ...year });
    const row = (k, l) => `<div>${l} <span class="add">+${number(b[k][0])}</span> <span class="del">−${number(b[k][1])}</span> · ${t('achievementsUi.lines.commitsN', { n: b[k][2] })}</div>`;
    tip.innerHTML = `<b>${esc(title)}</b>${who !== 'others' ? row('me', t('achievementsUi.lines.me')) : ''}${who !== 'me' ? row('others', t('achievementsUi.lines.others')) : ''}`;
    tip.hidden = false;
    const box = svg.parentElement.getBoundingClientRect(), r = e.target.getBoundingClientRect(), left = r.right - box.left + 8;
    tip.style.left = `${left + tip.offsetWidth > box.width ? r.left - box.left - tip.offsetWidth - 8 : left}px`;
  });
  svg.addEventListener('mouseleave', () => { tip.hidden = true; });
}
