// Session whose worktree was deleted: recreating it at the same path, where its branch stands, branch read from the
// conversation transcript. Real git repository in a temporary folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createWorktree, branchState } from '../projects.mjs';
import { branchOfConversation, moveConversation } from '../session-move.mjs';

const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' });

function repo() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-relocate-'));
  const main = path.join(base, 'App');
  fs.mkdirSync(main);
  git(main, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(main, 'a.txt'), 'a');
  git(main, 'add', 'a.txt');
  git(main, 'commit', '-q', '-m', 'init');
  return { base, main };
}

test('a deleted worktree is recreated at the same path, on its branch', async () => {
  const { base, main } = repo();
  const wt = await createWorktree(main, 'feature', 'main');
  fs.rmSync(wt, { recursive: true, force: true }); // deleted by hand: git still lists it
  assert.ok(!fs.existsSync(wt));
  const state = await branchState(main, 'feature');
  assert.deepEqual({ local: state.local, remote: state.remote }, { local: true, remote: false });
  const again = await createWorktree(main, 'feature', undefined, wt);
  assert.equal(path.resolve(again), path.resolve(wt));
  assert.ok(fs.existsSync(path.join(wt, 'a.txt')));
  fs.rmSync(base, { recursive: true, force: true });
});

test('a branch that is gone is created from the base at the old path', async () => {
  const { base, main } = repo();
  const at = path.join(base, 'App-old');
  const created = await createWorktree(main, 'old', 'main', at);
  assert.equal(path.resolve(created), path.resolve(at));
  assert.equal(git(at, 'branch', '--show-current').trim(), 'old');
  assert.deepEqual((await branchState(main, 'nope')), { local: false, remote: false, worktree: null });
  fs.rmSync(base, { recursive: true, force: true });
});

test('a branch open in a worktree is reported with that worktree', async () => {
  const { base, main } = repo();
  const wt = await createWorktree(main, 'busy', 'main');
  const state = await branchState(main, 'busy');
  assert.equal(path.resolve(state.worktree), path.resolve(wt));
  fs.rmSync(base, { recursive: true, force: true });
});

test('the branch of a conversation is read from the end of its transcript', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-home-'));
  const saved = { USERPROFILE: process.env.USERPROFILE, HOME: process.env.HOME };
  process.env.USERPROFILE = process.env.HOME = home;
  try {
    const dir = path.join(home, '.claude', 'projects', 'D--old');
    fs.mkdirSync(dir, { recursive: true });
    const lines = [{ gitBranch: 'first', cwd: 'D:\old' }, { gitBranch: 'develop', cwd: 'D:\old' }].map(o => JSON.stringify(o)).join('\n');
    fs.writeFileSync(path.join(dir, 'abc.jsonl'), lines);
    assert.equal(branchOfConversation('abc'), 'develop');
    assert.equal(branchOfConversation('missing'), null);
    // Attached to another folder: copied there with the new cwd, the original kept
    const target = path.join(home, 'new');
    fs.mkdirSync(target);
    moveConversation('abc', target, { copy: true, force: true });
    const copied = fs.readFileSync(path.join(home, '.claude', 'projects', path.resolve(target).replace(/[^a-zA-Z0-9]/g, '-'), 'abc.jsonl'), 'utf8');
    assert.ok(copied.includes(JSON.stringify(path.resolve(target)).slice(1, -1)));
    assert.ok(fs.existsSync(path.join(dir, 'abc.jsonl')));
    assert.throws(() => moveConversation('abc', target, { copy: true, force: true }), e => e.code === 'ALREADY_ATTACHED');
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(home, { recursive: true, force: true });
  }
});
