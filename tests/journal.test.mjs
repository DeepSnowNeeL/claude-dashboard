// Activity journal on disk: what updateBoard writes, and the report built from it. Runs in its own data folder
// (DASH_DIR is read when common.mjs loads, hence the dynamic imports).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-journal-'));
process.env.DASH_DIR = dir;
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const { sessions } = await import('../engine/registry.mjs');
const { updateBoard, count } = await import('../engine/board.mjs');
const { record, report, forgetSettings, backfill } = await import('../engine/journal.mjs');
const { localDay } = await import('../public/core/report.js');

const journal = () => { try { return fs.readdirSync(path.join(dir, 'journal')); } catch { return []; } };
const setReports = reports => { fs.writeFileSync(path.join(dir, 'options.json'), JSON.stringify({ reports })); forgetSettings(); };
const add = (slug, more = {}) => sessions.set(slug, { data: { slug, title: slug, step: 'framing', status: 'working', ...more }, receivedAt: new Date().toISOString() });

test('reports off: nothing is written, the report says so', async () => {
  add('n-off');
  record('n-off', 'started');
  updateBoard('n-off', { step: 'design', highlight: 'Something moved' });
  assert.deepEqual(await report('day'), { disabled: true, settings: { enabled: false, sprintStart: '', sprintDays: 14, sprintNumber: 1 } });
  assert.deepEqual(journal(), []);
  sessions.delete('n-off');
});

test('reports on: board changes land in the journal of the day and in the report', async () => {
  setReports({ enabled: true });
  add('n-one', { ticket: 'ABC-12', ticketUrl: 'https://tickets.example.com/ABC-12', driven: true });
  record('n-one', 'started');
  updateBoard('n-one', { step: 'design', highlight: 'Cause found', progress: [{ label: 'Framing', state: 'done' }], mrs: ['https://github.com/a/b/pull/3'] });
  updateBoard('n-one', { status: 'waiting' }); // a turn that ends: nothing to write
  count('n-one', { exchanges: 1 });
  count('n-one', { exchanges: 1 }); // once a day
  add('n-two', { parent: 'n-one' });
  record('n-two', 'started');
  updateBoard('n-two', { status: 'done' });
  const r = await report('day');
  assert.equal(r.period.from, localDay());
  assert.equal(r.subjects.length, 1, 'the launched session joins the subject of its parent');
  const [s] = r.subjects;
  assert.equal(s.key, 't:ABC-12');
  assert.equal(s.ticketUrl, 'https://tickets.example.com/ABC-12');
  assert.equal(s.fact, 'Cause found');
  assert.deepEqual(s.mrs, ['https://github.com/a/b/pull/3']);
  assert.deepEqual(s.sessions.map(x => [x.slug, x.open, x.ended]), [['n-one', true, false], ['n-two', true, true]]);
  assert.equal(s.sessions[0].tracker.id, 'simple', 'a driven session carries the tracker profile of its folder');
  assert.equal(s.sessions[1].tracker, null, 'a terminal session follows none');
  assert.deepEqual(s.events.map(e => e.type).sort(), ['ended', 'highlight', 'mr', 'progress', 'started', 'started', 'step']);
  assert.deepEqual(journal(), [`${localDay()}.jsonl`]);
  const lines = fs.readFileSync(path.join(dir, 'journal', journal()[0]), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(lines.filter(l => l.type === 'active').length, 1);
  assert.ok(lines.every(l => l.at && l.slug && l.title), 'each line carries what the session looked like');
  assert.ok(lines.filter(l => l.slug === 'n-one').every(l => l.tracker?.id === 'simple' && l.tracker.name));
});

test('backfill: only into an empty journal', async () => {
  backfill(path.join(dir, 'no-archive'));
  await report('day');
  assert.equal(journal().length, 1, 'the journal already has a day: nothing replayed');
});
