// Activity reports: settings, the report being displayed (signals of the report window), calls to the server and the
// channel between the report window and the dashboard. Spec: docs/specs/2026-12-02-activity-reports.md.
import { signal } from '../core/signals.js';
import { api } from '../core/api.js';
import { read, write } from '../core/storage.js';
import { localDay, isDay } from '../core/report.js';

// --- Settings (both windows) -----------------------------------------------------------------------------------------

/** `{ enabled, sprintStart, sprintDays, sprintNumber }`, null until read. */
export const reportSettings = signal(null);
export async function loadReportSettings() {
  reportSettings.set(await api('/api/reports/settings').catch(() => null));
  return reportSettings();
}
/** PC only (it writes options.json): `reports` whole or in part. */
export async function saveReportSettings(reports) {
  await api('/api/options', { reports });
  return loadReportSettings();
}

// --- Report window -----------------------------------------------------------------------------------------------------

const KINDS = ['day', 'week', 'sprint'];
/** What the address asks for: `#week/2026-12-02` (today's day report by default). */
export const view = signal({ kind: 'day', date: localDay() });
/** The report as the engine gives it (core/report.js `buildReport`), `{ disabled }`, `{ error }`, or null while loading. */
export const report = signal(null);
/** State of the merge requests of the report, by URL; they arrive after it. */
export const mrStates = signal({});
/** Project group and project kept (`''`: all; group `'-'`: the projects without group), remembered in this browser. */
export const filter = signal({ group: '', project: '', ...read('dash-report-filter', {}) });
/** Days picked in the strip of a week or a sprint: only the subjects that moved on one of them are kept. */
export const pickedDays = signal([]);

export function setFilter(change) {
  filter.set({ ...filter(), ...change });
  write('dash-report-filter', filter());
}

/** Changes the address; the report follows it. */
export function go(kind, date) {
  location.hash = `${KINDS.includes(kind) ? kind : 'day'}/${isDay(date) ? date : localDay()}`;
}

/** Reads the address into `view` (and forgets the picked days when the period changes). */
export function readAddress() {
  const [kind, date] = location.hash.slice(1).split('/');
  const next = { kind: KINDS.includes(kind) ? kind : 'day', date: isDay(date) ? date : localDay() };
  const now = view();
  if (next.kind === now.kind && next.date === now.date) return;
  pickedDays.set([]);
  view.set(next);
}

/** Loads the report of `view`, then the state of its merge requests. `quiet`: a refresh, the page keeps what it shows. */
export async function loadReport(quiet = false) {
  const asked = view();
  if (!quiet) report.set(null);
  let r;
  try { r = await api(`/api/reports?period=${asked.kind}&date=${asked.date}`); } catch (e) { r = { error: e.message }; }
  if (view() !== asked) return; // another period was asked meanwhile
  report.set(r);
  const urls = [...new Set((r.subjects || []).flatMap(s => s.mrs))];
  if (!urls.length) return;
  const states = await api(`/api/reports/mrs?urls=${encodeURIComponent(JSON.stringify(urls))}`).catch(() => null);
  if (states && view() === asked) mrStates.set({ ...mrStates(), ...states });
}

/** Subjects of the report after the group and project filter (the picked days are applied by the list). */
export function filteredSubjects() {
  const { group, project } = filter(), r = report();
  // A filter kept from another period may name a group or a project this one does not have: ignored
  const g = group === '-' || r?.groups?.some(x => x.id === group) ? group : '';
  const p = r?.projects?.some(x => x.id === project) ? project : '';
  return (r?.subjects || []).filter(s => (!g || (g === '-' ? !s.group : s.group?.id === g)) && (!p || s.project?.id === p));
}

// --- Between the report window and the dashboard -------------------------------------------------------------------------

const CHANNEL = 'dash-report';
const SLUG = /^[a-z0-9-]+$/;

/** Opens the report: the second window of the app, a named tab in a browser. */
export function openReportWindow() {
  if (window.desktop?.openReport) window.desktop.openReport();
  // An app started before it knew the report window (not restarted since the update): the default browser
  else if (window.desktop?.openExternal) window.desktop.openExternal(new URL('/report.html', location.href).href);
  else window.open('/report.html', 'dash-report');
}

/** Report window: shows the session in the dashboard (the window that answers), or opens a dashboard on it. */
export function openInDashboard(slug) {
  const channel = new BroadcastChannel(CHANNEL);
  let answered = false;
  channel.onmessage = e => { if (e.data?.opened === slug) answered = true; };
  channel.postMessage({ open: slug });
  setTimeout(() => {
    channel.close();
    if (answered) window.desktop?.focusMain?.();
    else window.open(`/#${slug}`, 'dash-main');
  }, 300);
}

/** Dashboard: `open(slug)` is called when a report window asks for a session. */
export function listenOpenRequests(open) {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = e => {
    const slug = e.data?.open;
    if (typeof slug !== 'string' || !SLUG.test(slug)) return;
    open(slug);
    channel.postMessage({ opened: slug });
  };
}
