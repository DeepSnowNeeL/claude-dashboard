// Decision statistics: answer lines to decision cards, per local day and per project (DASH_DIR/metrics.json).
// Counted live by onDevMessage (achievement-counters.mjs); the days before the first start are rebuilt once from the
// Claude Code transcripts. Spec: docs/specs/2026-12-03-decision-stats.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { DASH_DIR } from '../common.mjs';
import { projectOf, pathKey } from '../projects.mjs';
import { analyzeMessage } from './achievements/message.mjs';

export const METRICS_FILE = path.join(DASH_DIR, 'metrics.json');
const TRANSCRIPTS = path.join(os.homedir(), '.claude', 'projects');

const localDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const empty = () => ({ version: 1, backfillFrom: null, backfilledBefore: null, projects: {}, days: {} });

let state = null, plannedWrite = null;

function load() {
  if (state) return state;
  try { state = { ...empty(), ...JSON.parse(fs.readFileSync(METRICS_FILE, 'utf8')) }; } catch { state = empty(); }
  return state;
}
/** Reads the file again (tests). */
export const reloadDecisionStats = () => { state = null; return load(); };

export function writeDecisionStats() {
  clearTimeout(plannedWrite);
  plannedWrite = null;
  if (!state) return;
  fs.mkdirSync(path.dirname(METRICS_FILE), { recursive: true });
  fs.writeFileSync(`${METRICS_FILE}.tmp`, JSON.stringify(state, null, 2));
  fs.renameSync(`${METRICS_FILE}.tmp`, METRICS_FILE);
}
function scheduleWrite() {
  if (plannedWrite) return;
  plannedWrite = setTimeout(() => { try { writeDecisionStats(); } catch (e) { console.warn(`decision stats: ${e.message}`); } }, 1000);
  plannedWrite.unref?.();
}

/**
 * Adds counted lines (`analyzeMessage().lines`, the "explain" ones are skipped) to a project and a day.
 * @param {string} project path of the project (main worktree)
 */
export function addDecisions(project, lines, date = new Date(), s = load()) {
  const counted = lines.filter(l => !l.explain);
  if (!counted.length) return;
  const id = pathKey(project), day = localDay(date);
  s.projects[id] = project;
  const d = (s.days[day] ||= {});
  const c = (d[id] ||= { n: 0, follows: 0 });
  c.n += counted.length;
  c.follows += counted.filter(l => l.follows).length;
  if (s === state) scheduleWrite();
}

/** Live count of a developer message: the project is found from the session's folder. */
export async function countDecisions(dir, lines, date = new Date()) {
  if (!dir || !lines.some(l => !l.explain)) return;
  addDecisions(await projectOf(dir), lines, date);
}

export const decisionStats = () => load();

// --- History ---------------------------------------------------------------------------------------------------------

/** Decisions set by an update_board call (`etat`: sessions of the French build), or undefined if it sets none. */
function decisionsOfCall(input) {
  const d = input?.state?.decisions ?? input?.etat?.decisions;
  return Array.isArray(d) ? d : undefined;
}
/** Text typed by the developer, or null (tool result, meta, sidechain). */
function developerText(o) {
  if (o.isSidechain || o.isMeta) return null;
  const c = o.message?.content;
  if (typeof c === 'string') return c;
  if (!Array.isArray(c) || c.some(b => b.type === 'tool_result')) return null;
  return c.filter(b => b.type === 'text').map(b => b.text).join('\n') || null;
}

/**
 * Answer lines of one transcript, before a date. Lines that cannot hold either a decision call or a developer
 * message are skipped before parsing (the transcripts weigh gigabytes).
 * @param {AsyncIterable<string>|Iterable<string>} jsonLines
 * @returns {Promise<{ at: Date, cwd: string, lines: object[] }[]>}
 */
export async function transcriptDecisions(jsonLines, before) {
  const out = [];
  let current = [];
  for await (const l of jsonLines) {
    const call = l.includes('update_board'), user = l.includes('"type":"user"') && !l.includes('"tool_result"');
    if (!call && !user) continue;
    let o;
    try { o = JSON.parse(l); } catch { continue; }
    if (o.type === 'assistant' && !o.isSidechain) {
      for (const b of o.message?.content || []) {
        if (b.type !== 'tool_use' || !String(b.name).endsWith('update_board')) continue;
        const d = decisionsOfCall(b.input);
        if (d) current = d;
      }
    } else if (o.type === 'user' && current.length) {
      const text = developerText(o), at = new Date(o.timestamp);
      if (!text || !(at < before)) continue;
      const lines = analyzeMessage(text, current).lines.filter(x => !x.explain);
      if (lines.length) out.push({ at, cwd: o.cwd, lines });
    }
  }
  return out;
}

/**
 * Once: rebuilds the days before the first start from the transcripts, then marks it done. The start date is written
 * first and the history is merged only at the end: an engine stopped halfway starts again from the same date, without
 * counting twice what was counted live in between.
 */
export async function backfillDecisionStats({ now = new Date(), root = TRANSCRIPTS } = {}) {
  const s = load();
  if (s.backfilledBefore) return;
  if (!s.backfillFrom) { s.backfillFrom = now.toISOString(); writeDecisionStats(); }
  const before = new Date(s.backfillFrom), hist = empty();
  const projects = new Map(); // cwd → project, one git call per folder
  let dirs = [];
  try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()); } catch { /* no Claude Code history */ }
  for (const d of dirs) {
    let files = [];
    try { files = fs.readdirSync(path.join(root, d.name)).filter(f => f.endsWith('.jsonl')); } catch { continue; }
    for (const f of files) {
      const stream = fs.createReadStream(path.join(root, d.name, f), 'utf8');
      try {
        for (const r of await transcriptDecisions(readline.createInterface({ input: stream, crlfDelay: Infinity }), before)) {
          if (!r.cwd) continue;
          if (!projects.has(r.cwd)) projects.set(r.cwd, await projectOf(r.cwd));
          addDecisions(projects.get(r.cwd), r.lines, r.at, hist);
        }
      } catch (e) { console.warn(`decision stats: ${f}: ${e.message}`); } finally { stream.destroy(); }
    }
  }
  Object.assign(s.projects, hist.projects);
  for (const [day, byProject] of Object.entries(hist.days)) {
    for (const [id, c] of Object.entries(byProject)) {
      const t = ((s.days[day] ||= {})[id] ||= { n: 0, follows: 0 });
      t.n += c.n;
      t.follows += c.follows;
    }
  }
  s.backfilledBefore = s.backfillFrom;
  writeDecisionStats();
}
