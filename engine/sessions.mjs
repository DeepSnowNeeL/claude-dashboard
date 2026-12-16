// Driven sessions: creation, resume, end, callbacks given to driver.mjs, summary for the list, work in progress.
import { workDirsOfFeed } from './work-dirs.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createSession, feedFromHistory } from '../driver.mjs';
import { norm } from '../common.mjs';
import { t } from '../public/i18n/index.js';
import { tree, readGroups } from '../projects.mjs';
import { sessions, drivers } from './registry.mjs';
import { broadcast, broadcastFeed } from './broadcast.mjs';
import { updateBoard, count, clearBoard, markSeen, SESSIONS_DIR } from './board.mjs';
import { sessionAchievements } from './progress.mjs';
import { onRateLimit } from './plan-achievements.mjs';
import { onLaunch, recordParallel } from './achievement-counters.mjs';
import * as trackers from '../trackers.mjs';
import { record } from './journal.mjs';

export { sessions, drivers };

/** Driven session whose engine restarted: its JSON keeps the Claude session_id, it is resumed on demand. */
// Without sessionId: session created empty (▶ New session) before a restart; its first message starts a new
// conversation instead of resuming one
export const resumable = data => !!(data?.driven && data.cwd);

const callbacks = slug => ({
  updateBoard: fields => updateBoard(slug, fields), emit: ev => broadcastFeed(slug, ev),
  count: d => count(slug, d), notifyChange: () => broadcast(slug), clearBoard: () => clearBoard(slug),
  // Claude process stopped by itself (crash, conversation held elsewhere): forgotten, the next message restarts it
  onStopped: () => { if (drivers.get(slug)?.dead) { drivers.delete(slug); broadcast(slug); } },
  // Levels and achievements: records, XP and the session's own counters (data.stats.achievements)
  achievements: { ...sessionAchievements(slug), plan: onRateLimit, parallel: recordParallel },
  // Tools launch_session, list_sessions, message_session: a session acts on the others
  // Tracker: the one asked for, otherwise the parent's own choice when both are in the same repo
  launch: async ({ cwd, text, mode, prePlan, trackerChoice }) => {
    const mine = sessions.get(slug)?.data;
    const inherited = !trackerChoice && mine?.trackerChoice && trackers.sameRepo(mine.cwd, cwd) ? mine.trackerChoice : undefined;
    const created = newSession(cwd, text, mode, prePlan, undefined, slug, trackerChoice || inherited);
    onLaunch(slug);
    return created;
  },
  // set_tracker, scope "session": this session's own profile (null: back to its folder's)
  chooseTracker: choice => chooseTracker(slug, choice),
  currentTracker: () => trackers.trackerOfSession(sessions.get(slug)?.data),
  // Displayed title (the one set by the developer if they renamed it), project, worktree and group as in the tree
  list: async () => {
    const list = [...sessions].map(([s, v]) => summarize(s, v));
    const projects = await tree(list.map(x => x.cwd)).catch(() => []);
    const groups = readGroups();
    return list.map(({ slug, title, ticket, description, step, status, statusSummary, cwd, busy }) => {
      const project = projects.find(p => p.worktrees.some(w => norm(w.path) === norm(cwd || '')));
      const worktree = project?.worktrees.find(w => norm(w.path) === norm(cwd || ''));
      return {
        slug, title, ticket, description, step, status, statusSummary, busy, cwd,
        project: project?.name || null, branch: worktree?.branch || null, mainWorktree: worktree ? worktree.main : null,
        group: (project && groups.find(g => g.projects.includes(project.id))?.name) || null,
      };
    });
  },
  // Answers go to Claude (MCP tool results): English
  end: async target => (target === slug ? 'A session cannot end itself' : !sessions.has(target) ? `Unknown session: ${target}` : endSession(target)),
  write: async (target, text) => {
    if (!sessions.has(target)) return `Unknown session: ${target}`;
    if (!drivers.has(target) && !resumable(sessions.get(target).data)) return `${target} is not driven by the page`;
    (await resume(target)).send(sessionMessage(slug, text), 'end');
    return null;
  },
});

/** Envelope recognised by the page ("message from another session" card, link to the sender). */
function sessionMessage(from, text) {
  const title = sessions.get(from)?.data.title || from;
  return `<session-message from="${from}" title="${String(title).replace(/"/g, "'")}">\n${text}\n</session-message>`;
}

/** Session created empty (▶ New session) that never received anything: no conversation, no message, no `!` command. */
const isBlank = slug => {
  const { data } = sessions.get(slug);
  return !!data.driven && !data.sessionId && !(drivers.get(slug)?.feed || []).some(ev => ev.t === 'user' || ev.t === 'command');
};

/**
 * End a session (End button, end_session tool): its Claude process stops, it moves to "done" and stays
 * viewable; a message resumes it. A blank session (nothing ever written) is deleted instead: there is nothing to keep.
 * Returns null, or the error.
 */
export async function endSession(slug) {
  if (!sessions.has(slug)) return t('engine.errors.unknownSessionSlug', { slug });
  const blank = isBlank(slug);
  const s = drivers.get(slug);
  drivers.delete(slug);
  await s?.close();
  if (blank) {
    sessions.delete(slug);
    fs.rmSync(path.join(SESSIONS_DIR, `${slug}.json`), { force: true });
    broadcast('*');
    return null;
  }
  markSeen(slug); // an ended session has nothing left to read: the title bar, tray and tree stop counting it
  updateBoard(slug, { status: 'done', statusSummary: t('engine.status.ended'), endedAt: new Date().toISOString() });
  return null;
}

/**
 * Reopen an ended session (right click in the tree): back among the active ones, paused, as after a restart. No Claude
 * process is started: the next message resumes the conversation. Returns null, or the error.
 */
export function reopenSession(slug) {
  const data = sessions.get(slug)?.data;
  if (!data) return t('engine.errors.unknownSessionSlug', { slug });
  if (data.status === 'done') updateBoard(slug, { status: 'waiting', statusSummary: null, endedAt: null });
  return null;
}

/**
 * Reload (⋯ menu of the header): stops the Claude process and starts it again on the same conversation, as quitting the
 * terminal and `claude -r`: MCP servers, settings, skills, plugins and CLAUDE.md are read again. The displayed feed is
 * kept (permission cards and turn ends included), a line marks the reload. Returns null, or the error.
 */
export async function reloadSession(slug) {
  if (!sessions.has(slug)) return t('engine.errors.unknownSessionSlug', { slug });
  const { data } = sessions.get(slug);
  if (!drivers.has(slug) && !resumable(data)) return t('engine.errors.notDriven', { slug });
  const old = drivers.get(slug);
  drivers.delete(slug);
  if (old) {
    await old.close();
    // Same conversation resumed right after: wait for the old process to leave it (10 s at most)
    await Promise.race([old.finished, new Promise(ok => setTimeout(ok, 10_000))]);
  }
  const feed = old ? old.feed.filter(ev => !(ev.t === 'user' && ev.queued)) : null; // queued messages were not sent
  const s = await resume(slug, feed);
  s.feed.push({ id: `${slug}-reload-${Date.now().toString(36)}`, t: 'reloaded', at: new Date().toISOString() });
  broadcastFeed(slug, s.feed.at(-1));
  if (data.status === 'done') updateBoard(slug, { status: 'waiting', statusSummary: null, endedAt: null });
  else broadcast(slug);
  return null;
}

/**
 * New driven session in `cwd`, with its first message. Returns its slug. `parent`: slug of the session that launched it
 * (launch_session), kept in its JSON (card in the parent's feed, place in the tree); its first message then goes in the
 * envelope of the messages between sessions, so the page shows who wrote it.
 */
export function newSession(cwd, text, mode = 'all', prePlan, model, parent, trackerChoice) {
  const slug = `n-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`;
  const empty = !String(text || '').trim(); // created with one click ("+" of a worktree): it waits for its first message
  const data = { slug, title: t('engine.newSessionTitle'), description: String(text || '').slice(0, 140), project: path.basename(cwd), cwd, mode, ...(prePlan ? { prePlanMode: prePlan } : {}), ...(model ? { modelChoice: model } : {}), ...(parent ? { parent } : {}), ...(trackerChoice ? { trackerChoice } : {}), status: empty ? 'waiting' : 'working', ...(empty ? { statusSummary: t('engine.status.ready') } : {}), step: 'framing', driven: true };
  sessions.set(slug, { data, receivedAt: new Date().toISOString() });
  record(slug, 'started'); // activity reports
  const s = createSession({ slug, cwd, mode, prePlan, model, trackerChoice, ...callbacks(slug) });
  drivers.set(slug, s);
  s.devTurn = true; // the first turn is not "autonomous"
  if (!empty) s.send(parent ? sessionMessage(parent, String(text)) : String(text));
  else updateBoard(slug, {}); // writes its JSON right away (otherwise nothing on disk before the first message)
  broadcast('*'); // the list and the tree of the pages (new worktree included)
  return slug;
}

// Sessions whose tracker changed while they were working: reloaded as soon as their turn, agents and shells are over
const pendingReloads = new Set();
let reloadTimer = null;
function reloadWhenIdle(slug) {
  pendingReloads.add(slug);
  if (reloadTimer) return;
  reloadTimer = setInterval(() => {
    for (const x of [...pendingReloads]) {
      const p = drivers.get(x);
      if (!p) { pendingReloads.delete(x); continue; } // paused or ended meanwhile: the instructions are read at resume
      if (p.busy || p.runningAgents?.() || p.runningShells?.()) continue;
      pendingReloads.delete(x);
      reloadSession(x).catch(() => {});
    }
    if (!pendingReloads.size) { clearInterval(reloadTimer); reloadTimer = null; }
  }, 2000);
}

/**
 * Tracker profile of one session (header menu, set_tracker "session"): `choice` = a `trackerChoice` (reference
 * `{ profile }` or full profile), null for its folder's. The panel follows at once; Claude gets the new instructions
 * through a reload (right away when nothing runs, otherwise when it is over; a paused or ended session reads them when
 * it resumes). Returns an error text or null.
 */
export function chooseTracker(slug, choice) {
  if (!sessions.has(slug)) return t('engine.errors.unknownSessionSlug', { slug });
  updateBoard(slug, { trackerChoice: choice || null });
  if (drivers.has(slug)) reloadWhenIdle(slug);
  return null;
}

/** Restarts the query of a resumable session, with the feed rebuilt from its history (or the one given, reload). */
/**
 * A session from before `workDirs` (or resumed from the terminal): the folders it worked in are read once from its
 * history. Not awaited: the panel gets them when git has answered.
 */
export function backfillWorkDirs(slug, feed) {
  const data = sessions.get(slug)?.data;
  if (!data || data.workDirs !== undefined) return;
  data.workDirs = []; // read once, even when the history has no edit
  workDirsOfFeed(feed).then(dirs => { if (dirs.length && sessions.has(slug)) for (const d of dirs.reverse()) updateBoard(slug, { workDir: d }); }, () => {});
}

export async function resume(slug, feed) {
  if (drivers.has(slug)) return drivers.get(slug);
  const { data } = sessions.get(slug);
  const initialFeed = feed || (data.sessionId ? await feedFromHistory(slug, data.sessionId, data.cwd) : []);
  backfillWorkDirs(slug, initialFeed);
  if (drivers.has(slug)) return drivers.get(slug); // concurrent resume while reading the history
  const s = createSession({ slug, cwd: data.cwd, mode: data.mode || 'all', prePlan: data.prePlanMode || undefined, model: data.modelChoice || undefined, trackerChoice: data.trackerChoice || undefined, resume: data.sessionId, initialFeed, ...callbacks(slug) });
  drivers.set(slug, s);
  // Session from before the counters: exchanges are found in the history, not Claude's time.
  if (!data.stats) count(slug, { exchanges: initialFeed.filter(ev => ev.t === 'user').length });
  return s;
}

export function summarize(slug, { data, receivedAt }) {
  const { title, ticket, ticketUrl, description, status, step, statusSummary, project, cwd, sessionId, parent, model } = data;
  const p = drivers.get(slug);
  // Tracker of its own (not its folder's): the tree shows its icon
  const mark = trackers.sessionTrackerMark(data);
  return {
    slug, title, ticket, ticketUrl, description, status, step, statusSummary, project, cwd, sessionId, parent, model, updatedAt: data.updatedAt || receivedAt,
    ...(mark ? { trackerIcon: mark.icon, trackerName: mark.name } : {}),
    driven: !!p || resumable(data), busy: !!p?.busy, runningAgents: p?.runningAgents() || 0, runningShells: p?.runningShells?.() || 0,
    blocked: p?.blocked?.() || null,
    // New items (Claude's text, agent or shell done, error) since the developer looked at the session; none once ended
    unread: status === 'done' ? 0 : Math.max(0, (data.stats?.newItems || 0) - (data.seen?.n || 0)),
  };
}

/** What an engine restart would cut: running turns, subagents, background shells, "!" commands. */
export function workInProgress() {
  return [...drivers].flatMap(([slug, p]) => {
    const what = [
      p.busy && t('engine.work.turn'),
      p.runningAgents() && t('engine.work.agents', { n: p.runningAgents() }),
      p.runningShells?.() && t('engine.work.shells', { n: p.runningShells() }),
      p.commandRunning?.() && t('engine.work.command'),
    ].filter(Boolean);
    return what.length ? [{ slug, title: sessions.get(slug)?.data.title, what }] : [];
  });
}
