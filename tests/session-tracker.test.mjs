// Tracker per session (trackerChoice) and icons of the tracker profiles (trackers.mjs).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-trk-'));
process.env.DASH_DIR = path.join(dir, 'dash');
const repo = name => {
  const r = path.join(dir, name);
  fs.mkdirSync(path.join(r, 'src'), { recursive: true });
  execFileSync('git', ['init', '-q', r]);
  return r;
};
const acme = repo('acme-api'), ops = repo('ops-tools');
const INFRA = {
  id: 'infra-check', name: 'Infra check', icon: '🖥️', steps: [{ key: 'inventory', label: 'Inventory' }],
  blocks: [{ key: 'servers', type: 'table', title: 'Servers' }],
};
let T;
before(async () => {
  (await import('../public/i18n/index.js')).setLanguage('en');
  T = await import('../trackers.mjs');
  T.writeTracker(null, 'default', 'dev');
  T.writeTracker(ops, 'install-repo', INFRA); // composed with /tracker for ops-tools
  T.writeTracker(acme, 'install-repo', 'simple'); // a reference: offered as the built-in it points to
});

test('available profiles: built-in ones first, then the composed ones, once each, with where they are', () => {
  const list = T.availableProfiles(acme);
  assert.deepEqual(list.map(p => p.id), ['dev', 'simple', 'infra-check']);
  const infra = list.find(p => p.id === 'infra-check');
  assert.equal(infra.origin, 'install-repo');
  assert.equal(infra.where, 'ops-tools');
  assert.equal(infra.icon, '🖥️');
  assert.equal(list.find(p => p.id === 'dev').icon, '🛠️');
});

test('the repo profile of the folder is offered too', () => {
  fs.mkdirSync(path.join(acme, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(acme, '.claude', 'tracker.json'), JSON.stringify({ ...INFRA, id: 'acme', name: 'Acme API', icon: undefined }));
  try {
    const p = T.availableProfiles(acme).find(x => x.id === 'acme');
    assert.equal(p.origin, 'repo');
    assert.equal(p.icon, T.FALLBACK_ICON);
    assert.ok(!T.availableProfiles(ops).some(x => x.id === 'acme'), 'only the repo of the folder');
  } finally { fs.rmSync(path.join(acme, '.claude'), { recursive: true, force: true }); }
});

test('a choice: a reference for a built-in profile, a copy for a composed one, an error for an unknown id', () => {
  assert.deepEqual(T.choiceFor('dev', acme), { profile: 'dev' });
  const copy = T.choiceFor('infra-check', acme);
  assert.equal(copy.name, 'Infra check');
  assert.equal(copy.blocks[0].key, 'servers');
  assert.throws(() => T.choiceFor('nope', acme), /unknown tracker profile/);
});

test('resolution of a session: preview > its own choice > its folder', () => {
  assert.equal(T.trackerOfSession({ cwd: acme }).profile.id, 'simple'); // install-repo reference of acme-api
  assert.equal(T.trackerOfSession({ cwd: acme }).source, 'install-repo');
  const chosen = T.trackerOfSession({ cwd: acme, trackerChoice: T.choiceFor('infra-check', acme) });
  assert.equal(chosen.profile.id, 'infra-check');
  assert.equal(chosen.source, 'session');
  assert.equal(chosen.icon, '🖥️');
  const preview = T.trackerOfSession({ cwd: acme, trackerChoice: { profile: 'dev' }, trackerPreview: INFRA });
  assert.equal(preview.source, 'preview');
  // A broken choice is ignored: back to the folder's
  assert.equal(T.trackerOfSession({ cwd: acme, trackerChoice: { profile: 'gone' } }).source, 'install-repo');
});

test('the tree mark only when the session profile is not its folder one', () => {
  assert.equal(T.sessionTrackerMark({ cwd: acme }), null);
  assert.equal(T.sessionTrackerMark({ cwd: acme, trackerChoice: { profile: 'simple' } }), null);
  assert.deepEqual(T.sessionTrackerMark({ cwd: acme, trackerChoice: { profile: 'dev' } }), { icon: '🛠️', name: 'Dev tracker' });
});

test('icons: the installation override wins, empty goes back to the profile own icon', () => {
  T.writeIcon('dev', '⚙️');
  assert.equal(T.iconOf(T.builtInProfiles().find(p => p.id === 'dev')), '⚙️');
  const dev = T.availableProfiles(acme).find(p => p.id === 'dev');
  assert.equal(dev.icon, '⚙️');
  assert.equal(dev.ownIcon, '🛠️');
  T.writeIcon('dev', '');
  assert.equal(T.iconOf(T.builtInProfiles().find(p => p.id === 'dev')), '🛠️');
  assert.throws(() => T.writeIcon('../x', '🙂'));
  assert.throws(() => T.writeIcon('dev', 'x'.repeat(40)));
});

test('a profile icon is checked', () => {
  assert.equal(T.profileError(INFRA), null);
  assert.match(T.profileError({ ...INFRA, icon: 'x'.repeat(40) }), /icon/);
  assert.match(T.profileError({ ...INFRA, icon: 3 }), /icon/);
});

test('the library: kept, offered to every folder, applied to none; never a built-in id', () => {
  const f = T.writeLibrary({ ...INFRA, id: 'servers-review', name: 'Servers review' });
  assert.ok(f.endsWith(path.join('trackers', 'servers-review.json')));
  const p = T.availableProfiles(acme).find(x => x.id === 'servers-review');
  assert.equal(p.origin, 'library');
  assert.ok(T.availableProfiles(ops).some(x => x.id === 'servers-review'));
  assert.notEqual(T.profileOf(acme).profile.id, 'servers-review');
  assert.equal(T.choiceFor('servers-review', acme).name, 'Servers review');
  assert.throws(() => T.writeLibrary({ ...INFRA, id: 'dev' }), /built-in/);
  assert.throws(() => T.writeLibrary('dev'), /full profile/);
});

test('same repo: a folder and its subfolder, not another repo', () => {
  assert.equal(T.sameRepo(acme, path.join(acme, 'src')), true);
  assert.equal(T.sameRepo(acme, ops), false);
  assert.equal(T.sameRepo(acme, null), false);
});
