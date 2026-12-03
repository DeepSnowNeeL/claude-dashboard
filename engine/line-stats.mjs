// Code statistics of the projects, from git: lines added / deleted per day, per project, me / the others (all branches,
// no merges), and the share of today's code written or modified in a period (git blame of the main worktree's HEAD).
// Everything is cached per commit and per file blob in DASH_DIR/line-stats.json: only new commits and changed files are
// read again (the whole history of a big repo takes about a minute, its blame a few minutes, once).
// Spec: docs/specs/2026-12-03-decision-stats.md.
import fs from 'node:fs';
import path from 'node:path';
import { DASH_DIR } from '../common.mjs';
import { execGit } from '../git-exec.mjs';
import { pathKey, tree, projectOf } from '../projects.mjs';
import { sessions } from './registry.mjs';
import { decisionStats } from './decision-stats.mjs';

export const LINE_STATS_FILE = path.join(DASH_DIR, 'line-stats.json');
const REFRESH_MS = 10 * 60_000, CHUNK = 200, BLAME_PARALLEL = 8;

/** Files that are not code written by someone: lock files, minified files, source maps, SVG. */
const EXCLUDED = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock|Gemfile\.lock|poetry\.lock|Cargo\.lock|go\.sum|[^/]+\.lock)$|\.(min\.js|min\.css|map|svg)$/i;
/** Path after a rename as numstat prints it: `src/{old => new}/x.js`, `old.js => new.js`. */
const renamed = p => String(p).replace(/\\/g, '/').replace(/\{[^{}]* => ([^{}]*)\}/g, '$1').replace(/^.* => /, '').replace(/\/\//g, '/');
export const countedFile = p => !EXCLUDED.test(renamed(p));

const localDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = seconds => localDay(new Date(Number(seconds) * 1000));

/**
 * `git log --numstat --format=%x00%H%x09%ae%x09%at` → one entry per commit, binary and excluded files left out.
 * @returns {{ hash, email, day, added, deleted }[]}
 */
export function parseLog(text) {
  const out = [];
  for (const block of String(text).split('\0').slice(1)) {
    const [head, ...lines] = block.split('\n');
    const [hash, email, at] = head.split('\t');
    if (!hash) continue;
    let added = 0, deleted = 0;
    for (const l of lines) {
      const m = l.match(/^(\d+)\t(\d+)\t(.+)$/); // binary files: "-\t-\tpath"
      if (m && countedFile(m[3])) { added += Number(m[1]); deleted += Number(m[2]); }
    }
    out.push({ hash, email: String(email || '').toLowerCase(), day: dayOf(at), added, deleted });
  }
  return out;
}

/**
 * `git blame --incremental` → lines per (day, author), from the commit that last changed each line.
 * @returns {[string, string, number][]} [day, email, lines]
 */
export function parseBlame(text) {
  const commits = new Map(), counts = new Map();
  let current = null;
  for (const l of String(text).split('\n')) {
    const g = l.match(/^([0-9a-f]{40}) \d+ \d+ (\d+)$/);
    if (g) {
      current = commits.get(g[1]) || { email: '', at: 0 };
      commits.set(g[1], current);
      counts.set(g[1], (counts.get(g[1]) || 0) + Number(g[2]));
      continue;
    }
    if (!current) continue;
    if (l.startsWith('author-mail ')) current.email = l.slice(12).replace(/^<|>$/g, '').toLowerCase();
    else if (l.startsWith('author-time ')) current.at = Number(l.slice(12));
  }
  const byKey = new Map();
  for (const [hash, n] of counts) {
    const c = commits.get(hash), key = `${dayOf(c.at)}\t${c.email}`;
    byKey.set(key, (byKey.get(key) || 0) + n);
  }
  return [...byKey].map(([k, n]) => [...k.split('\t'), n]);
}

// --- Cache -------------------------------------------------------------------------------------------------------------
let state = null, plannedWrite = null, running = null, lastRun = 0;
const progress = new Map(); // project id → { step, done, total } while it is read

function load() {
  if (state) return state;
  try { state = JSON.parse(fs.readFileSync(LINE_STATS_FILE, 'utf8')); } catch { state = { version: 1, projects: {} }; }
  return state;
}
function writeNow() {
  clearTimeout(plannedWrite);
  plannedWrite = null;
  if (!state) return;
  fs.mkdirSync(path.dirname(LINE_STATS_FILE), { recursive: true });
  fs.writeFileSync(`${LINE_STATS_FILE}.tmp`, JSON.stringify(state));
  fs.renameSync(`${LINE_STATS_FILE}.tmp`, LINE_STATS_FILE);
}
export const writeLineStats = () => { try { writeNow(); } catch { /* disk unavailable */ } };
function scheduleWrite() {
  if (plannedWrite) return;
  plannedWrite = setTimeout(() => { try { writeNow(); } catch (e) { console.warn(`line stats: ${e.message}`); } }, 5000);
  plannedWrite.unref?.();
}

/** Commits: the reachable ones only (a rebased or deleted commit leaves the count), the new ones read by chunks. */
async function readCommits(id, p) {
  const reachable = (await execGit(p.path, ['rev-list', '--all', '--no-merges'], { timeout: 120_000, maxBuffer: 256 * 1024 * 1024 })).split('\n').filter(Boolean);
  const keep = new Set(reachable);
  for (const h of Object.keys(p.commits)) if (!keep.has(h)) delete p.commits[h];
  const missing = reachable.filter(h => !p.commits[h]);
  for (let i = 0; i < missing.length; i += CHUNK) {
    progress.set(id, { step: 'commits', done: i, total: missing.length });
    const out = await execGit(p.path, ['log', '--no-walk=unsorted', '--numstat', '--format=%x00%H%x09%ae%x09%at', ...missing.slice(i, i + CHUNK)], { timeout: 300_000, maxBuffer: 256 * 1024 * 1024 });
    for (const c of parseLog(out)) p.commits[c.hash] = [c.day, c.email, c.added, c.deleted];
    scheduleWrite();
  }
}

/** Blame of each text file of HEAD, kept per path and blob: only the files that changed are read again. */
async function readBlame(id, p) {
  const head = (await execGit(p.path, ['rev-parse', 'HEAD'])).trim();
  const blobs = new Map();
  for (const e of (await execGit(p.path, ['ls-tree', '-r', '-z', 'HEAD'], { maxBuffer: 256 * 1024 * 1024 })).split('\0')) {
    const m = e.match(/^\d+ blob ([0-9a-f]+)\t(.+)$/);
    if (m && countedFile(m[2])) blobs.set(m[2], m[1]);
  }
  // Text files only (git grep -I leaves the binary ones out), with their line count
  const text = new Map();
  const grep = await execGit(p.path, ['grep', '-I', '-z', '-c', '', 'HEAD'], { timeout: 300_000, maxBuffer: 256 * 1024 * 1024 }).catch(() => '');
  for (const l of grep.split('\n')) {
    const [name, n] = l.split('\0');
    const file = name?.replace(/^HEAD:/, '');
    if (file && blobs.has(file)) text.set(file, Number(n) || 0);
  }
  const files = {};
  const todo = [];
  for (const [file] of text) {
    const key = `${file}\0${blobs.get(file)}`;
    if (p.files[key]) files[key] = p.files[key]; else todo.push([file, key]);
  }
  p.files = files; // forgets the files gone or changed
  p.lines = [...text.values()].reduce((a, b) => a + b, 0);
  p.head = head;
  let done = 0;
  const worker = async () => {
    while (todo.length) {
      const [file, key] = todo.shift();
      try { p.files[key] = parseBlame(await execGit(p.path, ['blame', '--incremental', head, '--', file], { timeout: 120_000, maxBuffer: 256 * 1024 * 1024 })); } catch { p.files[key] = []; }
      progress.set(id, { step: 'blame', done: ++done, total: done + todo.length });
      scheduleWrite();
    }
  };
  await Promise.all(Array.from({ length: BLAME_PARALLEL }, worker));
}

/** Projects read: those of the tree (session folders) and those of the decision statistics. */
async function projectPaths() {
  const dirs = [...sessions.values()].map(s => s.data?.cwd).filter(Boolean);
  const list = (await tree(dirs).catch(() => [])).map(p => p.path);
  for (const p of Object.values(decisionStats().projects || {})) list.push(await projectOf(p));
  const byId = new Map();
  for (const p of list) if (p && fs.existsSync(p)) byId.set(pathKey(p), p);
  return byId;
}

/** Reads every project again (one run at a time). */
export function refreshLineStats() {
  if (running) return running;
  running = (async () => {
    const s = load();
    for (const [id, dir] of await projectPaths()) {
      const p = (s.projects[id] ||= { path: dir, commits: {}, files: {}, lines: 0 });
      p.path = dir;
      try {
        await readCommits(id, p);
        await readBlame(id, p);
        p.error = null;
      } catch (e) { p.error = e.message.split('\n')[0]; } finally { progress.delete(id); }
      p.updatedAt = new Date().toISOString();
      scheduleWrite();
    }
    writeNow();
  })().catch(e => console.warn(`line stats: ${e.message}`)).finally(() => { running = null; lastRun = Date.now(); });
  return running;
}

let emailsCache = null;
/** Emails that are "me": the global git one and the one of each project (5 min cache: one git call per project). */
async function myEmails(dirs) {
  if (emailsCache && Date.now() - emailsCache.at < 5 * 60_000 && emailsCache.key === dirs.join('|')) return emailsCache.emails;
  const emails = new Set();
  const outputs = await Promise.all([...dirs.map(d => execGit(d, ['config', '--get-all', 'user.email']).catch(() => '')),
    execGit(process.cwd(), ['config', '--global', '--get-all', 'user.email']).catch(() => '')]);
  for (const out of outputs) for (const x of out.split('\n')) if (x.trim()) emails.add(x.trim().toLowerCase());
  emailsCache = { at: Date.now(), key: dirs.join('|'), emails };
  return emails;
}

/**
 * What the page draws: per day and project, [added, deleted, commits] for me then the others; per project, lines of
 * today's code and their last-change day, me / the others. Starts a reading in the background when it is old.
 */
export async function lineStatsView() {
  if (!running && Date.now() - lastRun > REFRESH_MS) refreshLineStats();
  const s = load(), me = await myEmails(Object.values(s.projects).map(p => p.path).filter(d => fs.existsSync(d)));
  const days = {}, code = {}, projects = {}, errors = {};
  for (const [id, p] of Object.entries(s.projects)) {
    projects[id] = p.path;
    if (p.error) errors[id] = p.error;
    for (const [day, email, a, d] of Object.values(p.commits)) {
      const row = ((days[day] ||= {})[id] ||= [0, 0, 0, 0, 0, 0]), o = me.has(email) ? 0 : 3;
      row[o] += a; row[o + 1] += d; row[o + 2] += 1;
    }
    const byDay = {};
    for (const entries of Object.values(p.files)) {
      for (const [day, email, n] of entries) (byDay[day] ||= [0, 0])[me.has(email) ? 0 : 1] += n;
    }
    code[id] = { lines: p.lines || 0, days: byDay };
  }
  return { me: [...me], computing: Object.fromEntries(progress), running: !!running, projects, errors, days, code };
}
