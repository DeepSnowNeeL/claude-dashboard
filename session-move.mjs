// Attaches a Claude Code conversation to another folder. Claude Code stores a conversation under the projects folder of
// its cwd (~/.claude/projects/<encoded folder>/<sessionId>.jsonl), so a session whose folder changed (or disappeared)
// can only be resumed once its transcript and subagents sit under the new folder. Shared by `dash.mjs move` and by the
// "folder missing" dialog of the page.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { t } from './public/i18n/index.js';

const PROJECTS_ROOT = () => path.join(os.homedir(), '.claude', 'projects');

/** Folder of ~/.claude/projects that holds the transcript of `sessionId` (other than `except`), or null. */
export function transcriptDir(sessionId, except) {
  const root = PROJECTS_ROOT();
  if (!fs.existsSync(root)) return null;
  const dirs = fs.readdirSync(root).map(d => path.join(root, d)).filter(d => !except || path.resolve(d) !== path.resolve(except));
  return dirs.find(d => fs.existsSync(path.join(d, `${sessionId}.jsonl`))) || null;
}

/**
 * Branch the conversation last ran on: Claude Code writes `gitBranch` on each transcript line. Read from the end of the
 * file only, a transcript can weigh tens of megabytes. Null when unknown (or when the line carries no branch).
 */
export function branchOfConversation(sessionId) {
  const dir = transcriptDir(sessionId);
  if (!dir) return null;
  const file = path.join(dir, `${sessionId}.jsonl`);
  const size = fs.statSync(file).size, length = Math.min(size, 256 * 1024);
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, size - length);
    const found = [...buf.toString('utf8').matchAll(/"gitBranch":"([^"]+)"/g)];
    const branch = found.at(-1)?.[1];
    return branch && branch !== 'HEAD' ? branch : null;
  } finally { fs.closeSync(fd); }
}

/**
 * Copies (or moves) the transcript and subagent files of `sessionId` under the projects folder of `folder`, rewriting
 * their `cwd`. `copy: false` keeps the old ones as `.moved`.
 * @param {string} sessionId Claude conversation id
 * @param {string} folder existing destination folder
 * @param {{copy?: boolean, force?: boolean}} [options] `force`: also when the session wrote less than a minute ago
 * @returns {{ newDir: string, transcript: string }} destination folder and original transcript path
 * @throws {Error} unknown folder, transcript not found, session too recent, or already attached to this folder (code `ALREADY_ATTACHED`)
 */
export function moveConversation(sessionId, folder, { copy = false, force = false } = {}) {
  if (!sessionId || !folder || !fs.existsSync(folder)) throw new Error(t('server.cli.moveUsage'));
  const root = PROJECTS_ROOT();
  const newDir = path.resolve(folder);
  const target = path.join(root, newDir.replace(/[^a-zA-Z0-9]/g, '-'));
  // The conversation is already under the destination (a previous copy): nothing to do
  if (fs.existsSync(path.join(target, `${sessionId}.jsonl`))) throw Object.assign(new Error(t('server.cli.alreadyAttached')), { code: 'ALREADY_ATTACHED' });
  const source = transcriptDir(sessionId);
  if (!source) throw new Error(t('server.cli.sessionNotFound', { id: sessionId, path: root }));
  const transcript = path.join(source, `${sessionId}.jsonl`);
  if (Date.now() - fs.statSync(transcript).mtimeMs < 60_000 && !force) throw new Error(t('server.cli.sessionTooRecent'));
  fs.mkdirSync(target, { recursive: true });
  const rewrite = (from, to) => fs.writeFileSync(to, fs.readFileSync(from, 'utf8').split('\n').map(l => {
    if (!l.includes('"cwd"')) return l;
    try { const o = JSON.parse(l); if (typeof o.cwd === 'string') o.cwd = newDir; return JSON.stringify(o); } catch { return l; }
  }).join('\n'));
  rewrite(transcript, path.join(target, `${sessionId}.jsonl`));
  const extra = path.join(source, sessionId); // subagents/, tool-results/
  if (fs.existsSync(extra)) {
    fs.cpSync(extra, path.join(target, sessionId), { recursive: true });
    for (const f of fs.readdirSync(path.join(target, sessionId), { recursive: true })) {
      const p = path.join(target, sessionId, f);
      if (p.endsWith('.jsonl')) rewrite(p, p);
    }
    if (!copy) fs.renameSync(extra, `${extra}.moved`);
  }
  if (!copy) fs.renameSync(transcript, `${transcript}.moved`); // copy: the original stays in place
  return { newDir, transcript };
}
