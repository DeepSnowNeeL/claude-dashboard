// Activity reports: periods (day, week, sprint) and the journal lines of a period gathered by subject. Pure, shared
// by the engine (which builds the report) and the page (which applies the state of the merge requests and the
// filters). Dates are 'YYYY-MM-DD' strings, computed in UTC so that no time zone shifts them.
// Spec: docs/specs/2026-12-02-activity-reports.md.
import { ticketKey, ticketUrlFrom } from './ticket.js';

const DAY_MS = 86400_000;
const toMs = d => Date.parse(`${d}T00:00:00Z`);
const fromMs = ms => new Date(ms).toISOString().slice(0, 10);

export const isDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(toMs(d)) && fromMs(toMs(d)) === d;
export const addDays = (d, n) => fromMs(toMs(d) + n * DAY_MS);
/** Day of the week, 0 = Sunday. */
export const weekday = d => new Date(toMs(d)).getUTCDay();
/** The day of a date in the local time zone of the process. */
export function localDay(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
/** Every day from `from` to `to`, both included. */
export function daysOf(from, to) {
  const days = [];
  for (let d = from; d <= to && days.length < 400; d = addDays(d, 1)) days.push(d);
  return days;
}
/** ISO week number (weeks start on Monday, week 1 holds the first Thursday of the year). */
export function isoWeek(d) {
  const thursday = toMs(d) + (3 - ((weekday(d) + 6) % 7)) * DAY_MS;
  const firstThursday = Date.UTC(new Date(thursday).getUTCFullYear(), 0, 4);
  return 1 + Math.round(((thursday - firstThursday) / DAY_MS - 3 + ((new Date(firstThursday).getUTCDay() + 6) % 7)) / 7);
}

export const SPRINT_LENGTHS = [7, 14, 21, 28];

/** The `reports` option as it is kept: `{ enabled, sprintStart ('' = no sprints), sprintDays, sprintNumber }`. */
export function cleanReportSettings(v) {
  const o = v && typeof v === 'object' ? v : {};
  return {
    enabled: o.enabled === true,
    sprintStart: isDay(o.sprintStart) ? o.sprintStart : '',
    sprintDays: SPRINT_LENGTHS.includes(Number(o.sprintDays)) ? Number(o.sprintDays) : 14,
    sprintNumber: Math.max(1, Math.min(9999, Math.round(Number(o.sprintNumber)) || 1)),
  };
}

/**
 * The period of `kind` that contains `date`: `{ kind, from, to }`, plus `number` for a sprint (the one starting at
 * `sprintStart` has the number `sprintNumber`). Null for a sprint when none is set or the date is before the first.
 * `weekStart`: first day of the week, 0 = Sunday (1 by default).
 */
export function periodOf(kind, date, { weekStart = 1, sprintStart = '', sprintDays = 14, sprintNumber = 1 } = {}) {
  if (!isDay(date)) return null;
  if (kind === 'week') {
    const from = addDays(date, -((weekday(date) - weekStart + 7) % 7));
    return { kind, from, to: addDays(from, 6) };
  }
  if (kind === 'sprint') {
    if (!isDay(sprintStart) || date < sprintStart) return null;
    const n = Math.floor((toMs(date) - toMs(sprintStart)) / (sprintDays * DAY_MS));
    const from = addDays(sprintStart, n * sprintDays);
    return { kind, from, to: addDays(from, sprintDays - 1), number: sprintNumber + n };
  }
  return { kind: 'day', from: date, to: date };
}

/** A date in the period before (`dir` < 0) or after the given one. */
export const neighbourDate = (period, dir) => (dir < 0 ? addDays(period.from, -1) : addDays(period.to, 1));

/** Lines that say a session worked (everything but the snapshot updates). */
const COUNTS = line => line.type !== 'meta';
/** Lines shown in the detail of a subject. */
const SHOWN = new Set(['started', 'ended', 'resumed', 'step', 'progress', 'mr', 'highlight', 'blocked']);

/** Key of the subject of a ticket: a key with letters is the same ticket everywhere, a bare number belongs to its project. */
const ticketSubject = (ticket, projectId) => (/[a-z]/i.test(ticket) ? `t:${ticket.toUpperCase()}` : `t:${projectId || ''}:${ticket}`);

/**
 * The report of a period.
 * @param {object} o
 * @param {{kind, from, to}} o.period
 * @param {object[]} o.lines journal lines of the period, oldest first, each with its `day`
 * @param {Record<string, object>} [o.live] sessions as they are now, by slug: `{ title, ticket, ticketUrl, description,
 *   status, blocked, parent, mrs, project: { id, name }, tracker: { id, name } }`
 * @param {string} o.today
 * @param {number[]} [o.weekend] days of the week off (0 = Sunday)
 * @param {object[]} [o.projects] projects of the tree: `{ id, name, color, icon, ticketUrl }`
 * @param {object[]} [o.groups] project groups: `{ id, name, color, projects: [ids] }`
 */
export function buildReport({ period, lines = [], live = {}, today, weekend = [6, 0], projects = [], groups = [] }) {
  const current = today >= period.from && today <= period.to; // the sessions as they are now belong to this period
  const inPeriod = lines.filter(l => l && l.slug && l.day >= period.from && l.day <= period.to);

  // What is known of each session: its last line, then its present state when the period is the current one
  const sessions = new Map();
  for (const l of inPeriod) {
    const s = sessions.get(l.slug) || { slug: l.slug, lines: [], ended: false, first: l.at };
    for (const k of ['title', 'ticket', 'ticketUrl', 'parent', 'project', 'tracker']) if (l[k]) s[k] = l[k];
    if (l.type === 'ended') { s.ended = true; s.endedOn = l.day; } else if (COUNTS(l)) s.ended = false;
    s.lines.push(l);
    sessions.set(l.slug, s);
  }
  for (const s of sessions.values()) {
    const now = live[s.slug];
    s.open = !!now; // still in the dashboard: its chip leads to it
    if (!now) continue;
    for (const k of ['title', 'ticket', 'ticketUrl', 'parent', 'tracker']) if (now[k]) s[k] = now[k];
    if (now.project && !s.project) s.project = now.project;
    s.description = now.description || '';
    if (current) {
      s.ended = now.status === 'done';
      s.blocked = now.blocked || null;
      s.mrs = now.mrs || [];
    }
  }

  // Subject of a session: its ticket, otherwise the one of the session that launched it, otherwise itself
  const subjectOf = (s, depth = 0) => {
    const ticket = ticketKey(s.ticket);
    if (ticket) return ticketSubject(ticket, s.project?.id);
    const parent = s.parent && depth < 10 ? sessions.get(s.parent) || (live[s.parent] && { slug: s.parent, ...live[s.parent] }) : null;
    return parent ? subjectOf(parent, depth + 1) : `s:${s.slug}`;
  };

  const bySubject = new Map();
  for (const s of [...sessions.values()].sort((a, b) => String(a.first).localeCompare(String(b.first)))) {
    const key = subjectOf(s);
    if (!bySubject.has(key)) bySubject.set(key, []);
    bySubject.get(key).push(s);
  }

  const projectOf = id => projects.find(p => p.id === id) || null;
  const subjects = [];
  for (const [key, list] of bySubject) {
    const main = list.find(s => ticketKey(s.ticket)) || list[0];
    const known = projectOf(main.project?.id);
    const project = main.project ? { id: main.project.id, name: known?.name || main.project.name || '', color: known?.color || null, icon: known?.icon || null } : null;
    const group = project ? groups.find(g => (g.projects || []).includes(project.id)) : null;
    const ticket = ticketKey(main.ticket);
    const all = list.flatMap(s => s.lines).sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const mrs = [...new Set([...all.filter(l => l.type === 'mr' && l.url).map(l => l.url), ...list.flatMap(s => s.mrs || [])])];
    const blocked = list.find(s => s.blocked);
    const since = blocked && [...blocked.lines].reverse().find(l => l.type === 'blocked' || l.type === 'unblocked');
    const sessionsEnded = list.every(s => s.ended);
    subjects.push({
      key, ticket: ticket || null,
      ticketUrl: ticket ? list.find(s => s.ticketUrl)?.ticketUrl || ticketUrlFrom(known?.ticketUrl, ticket) : null,
      title: list[0].title || list[0].slug, description: list[0].description || '',
      project, group: group ? { id: group.id, name: group.name, color: group.color || null } : null,
      sessions: list.map(s => ({ slug: s.slug, title: s.title || s.slug, open: s.open, ended: s.ended, tracker: s.tracker || null })),
      mrs,
      days: [...new Set(all.filter(COUNTS).map(l => l.day))].sort(),
      events: all.filter(l => SHOWN.has(l.type)).map(({ title, ticket: _t, ticketUrl: _u, parent: _p, project: _pr, cwd: _c, tracker: _tr, ...ev }) => ({ ...ev, session: title || ev.slug })),
      fact: all.filter(l => l.type === 'highlight' && l.text).at(-1)?.text || null,
      sessionsEnded, endedOn: sessionsEnded ? list.map(s => s.endedOn).filter(Boolean).sort().at(-1) || null : null,
      blocked: blocked ? { kind: blocked.blocked, slug: blocked.slug, since: since?.type === 'blocked' ? since.at : null } : null,
    });
  }

  const days = daysOf(period.from, period.to).map(date => ({
    date, weekend: weekend.includes(weekday(date)), future: date > today, today: date === today,
    subjects: subjects.filter(s => s.days.includes(date)).length,
  }));
  const present = (pick) => [...new Map(subjects.map(pick).filter(Boolean).map(x => [x.id, x])).values()].sort((a, b) => a.name.localeCompare(b.name));
  return { period, today, current, days, subjects, projects: present(s => s.project), groups: present(s => s.group) };
}

/**
 * Status of a subject: `blocked` (a session waits on a card), `done` (all its sessions are ended, or all its merge
 * requests are merged), `wip`. `mrStates`: `{ url: { state } }`, as far as the forges could be read.
 */
export function statusOf(subject, mrStates = {}) {
  if (subject.blocked) return 'blocked';
  if (subject.sessionsEnded) return 'done';
  return subject.mrs.length && subject.mrs.every(u => mrStates[u]?.state === 'merged') ? 'done' : 'wip';
}

/** The figures above a report, for the subjects given (after the filters). */
export function figures(subjects, mrStates = {}) {
  const count = status => subjects.filter(s => statusOf(s, mrStates) === status).length;
  const mrs = new Set(subjects.flatMap(s => s.mrs));
  return {
    subjects: subjects.length, done: count('done'), wip: count('wip'), blocked: count('blocked'),
    mrs: mrs.size, merged: [...mrs].filter(u => mrStates[u]?.state === 'merged').length,
    sessions: new Set(subjects.flatMap(s => s.sessions.map(x => x.slug))).size,
  };
}
