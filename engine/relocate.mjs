// A session whose folder no longer exists (worktree deleted): what the page needs to offer a way out, and the two ways
// out, recreating the worktree or attaching the conversation to another folder.
import fs from 'node:fs';
import path from 'node:path';
import { t } from '../public/i18n/index.js';
import { createWorktree, branchState, projectOf, pathKey } from '../projects.mjs';
import { branchOfConversation, moveConversation } from '../session-move.mjs';
import { sessions, drivers } from './registry.mjs';
import { updateBoard } from './board.mjs';

/** True when the session would have to start a Claude process in a folder that is gone (no live process holds it). */
export const folderMissing = (slug) => {
  const data = sessions.get(slug)?.data;
  return !!data?.cwd && !drivers.has(slug) && !fs.existsSync(data.cwd);
};

/**
 * What the page needs to offer a way out: the repository the folder belonged to, the branch the conversation last ran
 * on (read in its transcript) and where that branch stands, so the dialog proposes the right action.
 * @param {string} slug session
 * @returns {Promise<{ cwd: string, repo: string|null, branch: string|null, state: {local: boolean, remote: boolean, worktree: string|null}|null }|null>}
 *   null when the folder exists
 */
export async function missingFolderInfo(slug) {
  const data = sessions.get(slug)?.data;
  if (!data?.cwd || fs.existsSync(data.cwd)) return null;
  // projectOf finds the repo of a deleted folder from its parent; without one it answers the folder itself
  const found = await projectOf(data.cwd);
  const repo = found && pathKey(found) !== pathKey(data.cwd) && fs.existsSync(found) ? found : null;
  const branch = data.sessionId ? branchOfConversation(data.sessionId) : null;
  const state = repo && branch ? await branchState(repo, branch) : null;
  return { cwd: data.cwd, repo, branch, state };
}

/**
 * Gives the session a folder again.
 * `recreate`: git worktree at the same path, on `branch` (a branch that is gone is created from `base`), so the
 * conversation history, stored under that path, stays valid.
 * `folder`: another existing folder; the conversation is copied there (the original stays).
 * @param {string} slug session
 * @param {{ mode: 'recreate'|'folder', branch?: string, base?: string, folder?: string }} body
 * @returns {Promise<string>} the folder the session now uses
 * @throws {Error} unknown session, repository not found, branch or base missing, folder not found, git failure
 */
export async function relocate(slug, body) {
  const s = sessions.get(slug);
  if (!s) throw new Error(t('engine.errors.unknownSessionSlug', { slug }));
  const { data } = s;
  if (body.mode === 'folder') {
    const folder = String(body.folder || '').trim();
    if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw new Error(t('engine.errors.folderNotFound', { path: folder }));
    // A copy only when the conversation is not already under that folder (a previous attempt)
    try { moveConversation(data.sessionId, folder, { copy: true, force: true }); } catch (e) { if (e.code !== 'ALREADY_ATTACHED') throw e; }
    data.cwd = path.resolve(folder);
  } else {
    const info = await missingFolderInfo(slug);
    if (!info) return data.cwd; // came back by itself
    if (!info.repo) throw new Error(t('engine.errors.relocateNoRepo', { path: info.cwd }));
    const branch = String(body.branch || info.branch || '').trim();
    if (!branch) throw new Error(t('engine.errors.relocateNoBranch'));
    const state = await branchState(info.repo, branch);
    // Only on origin: the local branch is created from it, tracking it
    const base = String(body.base || '').trim() || (!state.local && state.remote ? `origin/${branch}` : '');
    if (!state.local && !state.remote && !base) throw new Error(t('engine.errors.relocateNoBase', { branch }));
    await createWorktree(info.repo, branch, state.local ? undefined : base, info.cwd);
  }
  data.project = path.basename(data.cwd);
  updateBoard(slug, {}); // writes the JSON
  return data.cwd;
}
