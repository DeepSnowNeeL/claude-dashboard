// Activity report: the subjects of the period, one foldable row each (ticket, where it stands, merge requests,
// sessions, dated facts). Day and week are grouped by project, a sprint by status.
import { esc, safeUrl, skeleton } from '../../core/dom.js';
import { effect } from '../../core/signals.js';
import { t } from '../../i18n/index.js';
import { statusOf, weekday } from '../../core/report.js';
import { parseMrUrl, mrLabel } from '../../core/mr-url.js';
import { report, mrStates, pickedDays, filteredSubjects, openInDashboard } from '../../services/reports.js';
import { formatDay, formatTime, shownDays } from './format.js';

const STATUS_ICON = { done: '✅', wip: '🔄', blocked: '⛔' };
const BLOCK_ICON = { question: '❓', permission: '🔐', plan: '📋' };
const STATUS_COLOR = { blocked: 'var(--red)', wip: 'var(--link)', done: 'var(--green)' };

/** Rows left unfolded by the reader, by subject key: kept when the report is read again. */
const unfolded = new Set();

function mrChip(url) {
  const ref = parseMrUrl(url), state = mrStates()[url];
  if (!ref) return '';
  const ci = state?.ci === 'success' ? ' · CI ✓' : state?.ci === 'failed' ? ' · CI ✗' : state?.ci === 'running' ? ' · CI …' : '';
  const text = state?.state ? ` ${t(`report.mr.${state.draft && state.state === 'open' ? 'draft' : state.state}`)}${ci}` : '';
  return `<a class="rp-chip mr ${state?.state || ''} ${state?.ci === 'failed' ? 'fail' : ''}" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(state?.title || url)}">⑂ ${esc(mrLabel(ref))}${esc(text)} ↗</a>`;
}

/** Tracker profile the session worked with (Dev tracker, Simple tracker, one of yours…), as a small tag in its chip. */
const trackerTag = s => (s.tracker ? `<i class="rp-tracker" data-tracker="${esc(s.tracker.id)}" title="${esc(t('report.session.tracker', { name: s.tracker.name }))}">${s.tracker.icon ? `${esc(s.tracker.icon)} ` : ''}${esc(s.tracker.name)}</i>` : '');
const sessionChip = s => (s.open
  ? `<a class="rp-chip session" href="/#${esc(s.slug)}" data-slug="${esc(s.slug)}" title="${t('report.session.open')}">${esc(s.title)}${trackerTag(s)}</a>`
  : `<span class="rp-chip session gone" title="${t('report.session.archived')}">${esc(s.title)}${trackerTag(s)}</span>`);

/** A fact of the journal in words (HTML). */
function eventText(ev) {
  const session = `<b>${esc(ev.session)}</b>`;
  const mr = ev.type === 'mr' && parseMrUrl(ev.url);
  return ev.type === 'highlight' ? esc(ev.text)
    : ev.type === 'step' ? esc(t('report.events.step', { from: ev.from, to: ev.to }))
    : ev.type === 'progress' ? esc(t('report.events.progress', { label: ev.label }))
    : ev.type === 'mr' ? esc(t('report.events.mr', { mr: mr ? mrLabel(mr) : ev.url }))
    : ev.type === 'blocked' ? esc(t(`report.events.blocked.${BLOCK_ICON[ev.kind] ? ev.kind : 'question'}`))
    : `${esc(t(`report.events.${ev.type}`))} · ${session}`;
}

/** One dated fact of the detail: what the session declared, or what the journal saw (greyed). */
const eventRow = ev => `<div class="rp-event ${ev.type === 'highlight' ? '' : 'auto'}"><time>${esc(formatTime(ev.at))}</time><span>${eventText(ev)}</span></div>`;

function detail(s, kind) {
  if (!s.events.length) return `<div class="rp-detail"><div class="rp-event auto"><time></time><span>${t('report.events.none')}</span></div></div>`;
  let day = null;
  const rows = s.events.map(ev => {
    const heading = kind !== 'day' && ev.day !== day ? `<div class="rp-detail-day">${esc(formatDay(ev.day, { weekday: 'long', day: 'numeric', month: 'short' }))}</div>` : '';
    day = ev.day;
    return heading + eventRow(ev);
  });
  return `<div class="rp-detail">${rows.join('')}</div>`;
}

/** Where the subject stands, in one sentence (HTML): what a session declared, otherwise what it is about or its last fact. */
function factOf(s) {
  const last = s.events.at(-1);
  const text = s.fact || s.description ? esc(s.fact || s.description) : last ? `<span class="m">${eventText(last)}</span>` : '';
  const waiting = !s.blocked ? '' : s.blocked.since ? t('report.waitingSince', { time: formatTime(s.blocked.since) }) : t('report.waiting');
  return `${text}${waiting ? ` <span class="rp-waiting">${esc(waiting)}</span>` : ''}`;
}

function row(s, r, days, picked) {
  const kind = r.period.kind, status = statusOf(s, mrStates());
  const link = safeUrl(s.ticketUrl);
  const ticket = !s.ticket ? `<span class="rp-ticket none">${t('report.noTicket')}</span>`
    : link ? `<a class="rp-ticket" href="${esc(link)}" target="_blank" rel="noopener">${esc(s.ticket)} ↗</a>` : `<span class="rp-ticket">${esc(s.ticket)}</span>`;
  const badge = status === 'blocked' ? `<span class="rp-badge blocked">${BLOCK_ICON[s.blocked.kind] || '❓'} ${t(`report.blocked.${BLOCK_ICON[s.blocked.kind] ? s.blocked.kind : 'question'}`)}</span>`
    : `<span class="rp-badge ${status}">${t(`report.status.${status}`)}${status === 'done' && kind !== 'day' && s.endedOn ? ` ${esc(formatDay(s.endedOn, { weekday: 'short' }))}` : ''}</span>`;
  const strip = kind === 'day' ? '' : `<span class="rp-cells">${days.map((d, i) => `<i class="${s.days.includes(d.date) ? 'on' : d.future ? 'next' : ''} ${picked.includes(d.date) ? 'picked' : ''} ${i && d.weekStart ? 'gap' : ''}" title="${esc(formatDay(d.date, { weekday: 'long', day: 'numeric', month: 'short' }))}">${esc(formatDay(d.date, { weekday: 'narrow' }))}</i>`).join('')}</span>`;
  return `<details class="rp-item" data-key="${esc(s.key)}" ${unfolded.has(s.key) ? 'open' : ''}>
    <summary>
      <span class="rp-status">${STATUS_ICON[status]}</span>
      <div class="rp-body">
        <div class="rp-head">${ticket}<span class="rp-title">${esc(s.title)}</span>${kind === 'sprint' && s.project ? `<span class="m">${esc(s.project.name)}</span>` : ''}</div>
        <div class="rp-fact">${factOf(s)}</div>
        <div class="rp-links">${s.mrs.map(mrChip).join('')}${s.sessions.map(sessionChip).join('')}</div>
      </div>
      <div class="rp-side">${badge}${strip}</div>
    </summary>
    ${detail(s, kind)}
  </details>`;
}

/** Blocks of the list: by project (day, week) or by status (sprint): `[{ title, color, subjects }]`. */
function blocks(subjects, kind) {
  if (kind === 'sprint') {
    return ['blocked', 'wip', 'done'].map(status => ({
      title: `${STATUS_ICON[status]} ${t(`report.status.${status}`)}`, color: STATUS_COLOR[status], subjects: subjects.filter(s => statusOf(s, mrStates()) === status),
    })).filter(b => b.subjects.length);
  }
  const byProject = new Map();
  for (const s of subjects) {
    const id = s.project?.id || '';
    if (!byProject.has(id)) byProject.set(id, { title: `${s.project?.icon ? `${s.project.icon} ` : ''}${s.project?.name || t('report.noProject')}`, color: s.project?.color || s.group?.color || null, subjects: [] });
    byProject.get(id).subjects.push(s);
  }
  return [...byProject.values()].sort((a, b) => a.title.localeCompare(b.title));
}

export function mountSubjects(el) {
  effect(() => {
    const r = report();
    if (!r) { el.innerHTML = skeleton('lines', 8); return; }
    if (r.disabled) { el.innerHTML = `<div class="rp-empty"><b>${t('report.disabled.title')}</b><p>${t('report.disabled.help')}</p></div>`; return; }
    if (r.error || !r.period) { el.innerHTML = `<div class="rp-empty">${esc(r.error || '')}</div>`; return; }
    const picked = pickedDays(), kind = r.period.kind;
    const all = filteredSubjects();
    const subjects = picked.length ? all.filter(s => picked.some(d => s.days.includes(d))) : all;
    if (!subjects.length) { el.innerHTML = `<div class="rp-empty">${t(r.subjects.length ? 'report.empty.filter' : `report.empty.${kind}`)}</div>`; return; }
    const counts = Object.fromEntries(r.days.map(d => [d.date, all.filter(s => s.days.includes(d.date)).length]));
    const days = shownDays(r, counts).map(d => ({ ...d, weekStart: weekday(d.date) === r.weekStart }));
    el.className = `rp-subjects kind-${kind}`;
    el.innerHTML = blocks(subjects, kind).map(b => `<section class="rp-block" ${b.color ? `style="--block:${esc(b.color)}"` : ''}>
      <h2>${esc(b.title)} <span class="m">${t('report.subjects', { n: b.subjects.length })}</span></h2>
      ${b.subjects.map(s => row(s, r, days, picked)).join('')}</section>`).join('');
  });
  // `toggle` does not bubble: caught on the way down
  el.addEventListener('toggle', e => {
    const key = e.target.dataset?.key;
    if (!key) return;
    if (e.target.open) unfolded.add(key); else unfolded.delete(key);
  }, true);
  el.addEventListener('click', e => {
    const chip = e.target.closest('a[data-slug]');
    if (!chip) return;
    e.preventDefault(); // the session opens in the dashboard, this window stays on the report
    openInDashboard(chip.dataset.slug);
  });
}
