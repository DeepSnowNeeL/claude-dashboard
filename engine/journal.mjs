// Activity journal: one line per thing that moved in a session, in DASH_DIR/journal/<day>.jsonl, read back by the
// activity reports (day, week, sprint). Optional (`reports.enabled` of options.json): off, nothing is written.
// Spec: docs/specs/2026-12-02-activity-reports.md.
import fs from 'node:fs';
import path from 'node:path';
import { DASH_DIR } from '../common.mjs';
import { tree, readGroups, pathKey } from '../projects.mjs';
import * as trackers from '../trackers.mjs';
import { sessions, drivers } from './registry.mjs';
import { cleanReportSettings, periodOf, buildReport, localDay, isDay } from '../public/core/report.js';
import { branchTicket } from '../public/core/ticket.js';

const JOURNAL_DIR = path.join(DASH_DIR, 'journal');
const OPTIONS_FILE = path.join(DASH_DIR, 'options.json');

// Read at each event: kept a few seconds (the options route forgets it when it writes)
let settingsCache = null;
export function reportSettings() {
  if (settingsCache && Date.now() - settingsCache.at < 5000) return settingsCache.value;
  let value;
  try { value = cleanReportSettings(JSON.parse(fs.readFileSync(OPTIONS_FILE, 'utf8')).reports); } catch { value = cleanReportSettings(); }
  settingsCache = { at: Date.now(), value };
  return value;
}
export const forgetSettings = () => { settingsCache = null; };
const enabled = () => reportSettings().enabled;

/** Project of a folder (`{ id, name }`, the main worktree of its repo) and the ticket read in its branch. Kept 10 min. */
const places = new Map();
async function placeOf(cwd, fallbackName) {
  const k = cwd ? pathKey(cwd) : '';
  const hit = places.get(k);
  if (hit && Date.now() - hit.at < 600_000) return hit.value;
  let value = { project: cwd ? { id: k, name: fallbackName || path.basename(cwd) } : null, ticket: '' };
  try {
    const project = cwd && (await tree([cwd])).find(p => p.worktrees.some(w => k === w.id || k.startsWith(`${w.id}/`)));
    if (project) {
      const worktree = project.worktrees.filter(w => k === w.id || k.startsWith(`${w.id}/`)).sort((a, b) => b.id.length - a.id.length)[0];
      // The branch names the ticket only in a worktree made for it: the main worktree stays on a branch for weeks
      // while its sessions deal with anything
      value = { project: { id: project.id, name: project.name }, ticket: worktree.main ? '' : branchTicket(worktree.branch) };
    }
  } catch { /* git unavailable: the folder itself */ }
  places.set(k, { at: Date.now(), value });
  return value;
}

/**
 * Tracker profile a driven session works with (`{ id, name }`: the /tracker preview, otherwise the one of its folder);
 * null for a terminal session, which follows no profile of the dashboard.
 */
function trackerOf(data) {
  if (!data.driven) return null;
  try {
    const p = data.trackerPreview ? trackers.localizeProfile(data.trackerPreview) : trackers.profileOf(data.cwd).profile;
    return p?.id ? { id: String(p.id), name: String(p.name || p.id) } : null;
  } catch { return null; }
}

// Lines are written one after the other, in the order they were recorded (the project lookup is asynchronous)
let queue = Promise.resolve();
function write(data, type, more, at) {
  const line = {
    at: at.toISOString(), slug: data.slug, type, ...more, title: data.title || '',
    ...(data.ticket ? { ticket: String(data.ticket) } : {}), ...(data.ticketUrl ? { ticketUrl: data.ticketUrl } : {}),
    ...(data.parent ? { parent: data.parent } : {}), ...(data.cwd ? { cwd: data.cwd } : {}),
  };
  const tracker = trackerOf(data);
  if (tracker) line.tracker = tracker;
  queue = queue.then(async () => {
    const place = await placeOf(data.cwd, data.project);
    if (place.project) line.project = place.project;
    if (!line.ticket && place.ticket) line.ticket = place.ticket;
    fs.mkdirSync(JOURNAL_DIR, { recursive: true });
    fs.appendFileSync(path.join(JOURNAL_DIR, `${localDay(at)}.jsonl`), `${JSON.stringify(line)}\n`);
  }).catch(e => console.warn(`journal: ${e.message}`));
}

/** Records an event of a session (see the spec for the types). Nothing when the reports are off. */
export function record(slug, type, more = {}, at = new Date()) {
  const data = sessions.get(slug)?.data;
  if (data && enabled()) write(data, type, more, at);
}

/** First exchange of the day in a session: the subject counts as worked on that day, even when nothing else moved. */
const activeDays = new Set();
export function recordActive(slug) {
  const key = `${slug}:${localDay()}`;
  if (activeDays.has(key) || !enabled()) return;
  activeDays.add(key);
  record(slug, 'active');
}

/** What the report needs to know of a session before a change. */
export const snapshot = data => ({
  step: data.step, status: data.status, title: data.title, ticket: data.ticket, highlight: data.highlight,
  mrs: [...(data.mrs || [])], done: (Array.isArray(data.progress) ? data.progress : []).filter(p => p?.state === 'done').map(p => p.label),
});

/** Events of a change of a session: `before` and `after` are two `snapshot()`. Pure. */
export function changes(before, after) {
  const events = [];
  if (after.status === 'done' && before.status !== 'done') events.push(['ended']);
  if (before.status === 'done' && after.status !== 'done') events.push(['resumed']);
  if (after.step && before.step && after.step !== before.step) events.push(['step', { from: before.step, to: after.step }]);
  for (const label of after.done) if (label && !before.done.includes(label)) events.push(['progress', { label: String(label).slice(0, 200) }]);
  for (const url of after.mrs) if (!before.mrs.includes(url)) events.push(['mr', { url }]);
  if (after.highlight && after.highlight !== before.highlight) events.push(['highlight', { text: after.highlight }]);
  if (!events.length && (after.title !== before.title || after.ticket !== before.ticket)) events.push(['meta']);
  return events;
}

/** Called by updateBoard around a change: records what moved. */
export function recordChanges(slug, before) {
  const data = sessions.get(slug)?.data;
  if (!data || !enabled()) return;
  for (const [type, more] of changes(before, snapshot(data))) record(slug, type, more);
}

// Cards that block a session (question, permission, plan): seen from here every 20 s, the driver does not report them
const blockedNow = new Map();
function watchBlocked() {
  if (!enabled()) return;
  for (const [slug, driver] of drivers) {
    const kind = driver.blocked?.() || null;
    if (kind === (blockedNow.get(slug) || null)) continue;
    if (kind) { blockedNow.set(slug, kind); record(slug, 'blocked', { kind }); } else { blockedNow.delete(slug); record(slug, 'unblocked'); }
  }
  for (const slug of blockedNow.keys()) if (!drivers.has(slug)) blockedNow.delete(slug);
}

const hasJournal = () => { try { return fs.readdirSync(JOURNAL_DIR).some(f => f.endsWith('.jsonl')); } catch { return false; } };

/**
 * Reports just turned on: the sessions present (archived ones included) are replayed roughly, so the first report is
 * not empty. Only when the journal has no day yet.
 */
export function backfill(archiveDir) {
  if (!enabled() || hasJournal()) return;
  const all = [...sessions.values()].map(v => v.data);
  try {
    for (const f of fs.readdirSync(archiveDir)) {
      if (f.endsWith('.json')) try { all.push(JSON.parse(fs.readFileSync(path.join(archiveDir, f), 'utf8'))); } catch { /* unreadable: skipped */ }
    }
  } catch { /* no archive */ }
  const date = v => { const d = new Date(v); return Number.isFinite(d.getTime()) ? d : null; };
  for (const data of all) {
    if (!data?.slug) continue;
    // Creation: the first exchange, otherwise the date in the slug (n-<time in base 36>…)
    const start = date(data.stats?.achievements?.start) || date(parseInt(String(data.slug).slice(2, 10), 36));
    const last = date(data.endedAt) || date(data.updatedAt) || start;
    if (!start || !last || start.getFullYear() < 2020) continue;
    write(data, 'started', { backfill: true }, start);
    for (const url of data.mrs || []) write(data, 'mr', { url, backfill: true }, last);
    if (data.highlight) write(data, 'highlight', { text: data.highlight, backfill: true }, last);
    if (data.status === 'done') write(data, 'ended', { backfill: true }, last);
    else if (localDay(last) !== localDay(start)) write(data, 'active', { backfill: true }, last);
  }
}

/** Journal lines of the days `from` to `to`, oldest first, each with its `day`. */
function read(from, to) {
  const lines = [];
  let files = [];
  try { files = fs.readdirSync(JOURNAL_DIR).filter(f => f.endsWith('.jsonl')).sort(); } catch { /* no journal yet */ }
  for (const f of files) {
    const day = f.slice(0, -6);
    if (!isDay(day) || day < from || day > to) continue;
    for (const text of fs.readFileSync(path.join(JOURNAL_DIR, f), 'utf8').split('\n')) {
      if (text.trim()) try { lines.push({ ...JSON.parse(text), day }); } catch { /* cut line: skipped */ }
    }
  }
  return lines.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

/** First day of the week and days off of the computer's locale (0 = Sunday); Monday and the weekend by default. */
function weekOf() {
  try {
    const locale = new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale);
    const info = locale.getWeekInfo?.() || locale.weekInfo;
    if (info) return { weekStart: info.firstDay % 7, weekend: info.weekend.map(d => d % 7) };
  } catch { /* unknown locale */ }
  return { weekStart: 1, weekend: [6, 0] };
}

/** The report of the period of `kind` (day, week, sprint) that contains `date` (today by default). */
export async function report(kind, date) {
  const settings = reportSettings();
  if (!settings.enabled) return { disabled: true, settings };
  const today = localDay(), week = weekOf();
  const day = isDay(date) ? date : today;
  const period = periodOf(['week', 'sprint'].includes(kind) ? kind : 'day', day, { ...settings, ...week }) || periodOf('week', day, week);
  await queue; // lines being written
  const lines = read(period.from, period.to);
  const live = {};
  for (const [slug, { data }] of sessions) {
    const { title, ticket, ticketUrl, description, status, parent, mrs, cwd, project } = data;
    const place = await placeOf(cwd, project);
    live[slug] = { title, ticket: ticket || place.ticket, ticketUrl, description, status, parent, mrs, project: place.project, tracker: trackerOf(data), blocked: drivers.get(slug)?.blocked?.() || null };
  }
  const cwds = [...new Set([...sessions.values()].map(v => v.data.cwd).filter(Boolean))];
  const projects = await tree(cwds).catch(() => []);
  return { ...buildReport({ period, lines, live, today, weekend: week.weekend, projects, groups: readGroups() }), weekStart: week.weekStart, settings };
}

/** Engine start: the blocked cards are watched, and a journal still empty is filled from the sessions present. */
export function startJournal(archiveDir) {
  setInterval(watchBlocked, 20_000).unref();
  backfill(archiveDir);
}
