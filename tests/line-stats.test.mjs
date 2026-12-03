import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DASH_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-lines-'));
const { parseLog, parseBlame, countedFile } = await import('../engine/line-stats.mjs');
const day = s => { const d = new Date(s * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('countedFile leaves out lock files, minified files, maps and SVG', () => {
  for (const f of ['package-lock.json', 'web/yarn.lock', 'a/b/Cargo.lock', 'dist/app.min.js', 'x.js.map', 'logo.svg', 'src/{old => package-lock.json}']) assert.equal(countedFile(f), false, f);
  for (const f of ['src/app.js', 'README.md', 'lockfile.js', 'src/{a => b}/x.ts']) assert.equal(countedFile(f), true, f);
});

test('parseLog sums the counted files of each commit, binary ones left out', () => {
  const out = '\0aaa\tMe@Example.com\t1764756000\n\n10\t2\tsrc/a.js\n5\t0\tpackage-lock.json\n-\t-\timg.png\n3\t4\tb.md\n'
    + '\0bbb\tother@x.fr\t1764842400\n\n1\t1\tc.js\n';
  assert.deepEqual(parseLog(out), [
    { hash: 'aaa', email: 'me@example.com', day: day(1764756000), added: 13, deleted: 6 },
    { hash: 'bbb', email: 'other@x.fr', day: day(1764842400), added: 1, deleted: 1 },
  ]);
});

test('parseBlame counts the lines per day and author, the commit header given once', () => {
  const a = 'a'.repeat(40), b = 'b'.repeat(40);
  const out = [`${a} 1 1 3`, 'author Me', 'author-mail <me@x.fr>', 'author-time 1764756000', 'filename f.js',
    `${b} 4 4 2`, 'author-mail <Them@x.fr>', 'author-time 1764842400', 'filename f.js',
    `${a} 10 6 5`, 'filename f.js'].join('\n');
  assert.deepEqual(parseBlame(out).sort(), [[day(1764756000), 'me@x.fr', 8], [day(1764842400), 'them@x.fr', 2]].sort());
});

test('aggregateLines sums the period, me / the others, and the share of the code changed', async () => {
  const { aggregateLines } = await import('../public/components/line-stats.js');
  const stats = {
    projects: { 'e:/app': 'E:\app' },
    days: { '2026-12-01': { 'e:/app': [10, 2, 1, 5, 5, 2] }, '2026-10-01': { 'e:/app': [100, 0, 1, 0, 0, 0] } },
    code: { 'e:/app': { lines: 200, days: { '2026-12-01': [8, 3], '2026-10-01': [50, 0] } } },
  };
  const a = aggregateLines(stats, [{ id: 'e:/app', name: 'App', color: '#123456' }], 7, new Date(2026, 11, 3));
  assert.deepEqual(a.total, { me: [10, 2, 1], others: [5, 5, 2], code: [8, 3], all: [15, 7, 3] });
  assert.equal(a.lines, 200);
  assert.equal(a.bars.length, 7);
  assert.equal(a.projects[0].name, 'App');
  const all = aggregateLines(stats, [], 0, new Date(2026, 11, 3));
  assert.deepEqual(all.total.me, [110, 2, 2]);
  assert.equal(all.bars.length, 64); // from 1 October: one bar per day up to 120 days, per week beyond
});

test('aggregateLines: everyone adds me and the others, a project filters the others out', async () => {
  const { aggregateLines } = await import('../public/components/line-stats.js');
  const stats = {
    projects: { 'e:/a': 'E:\a', 'e:/b': 'E:\b' },
    days: { '2026-12-01': { 'e:/a': [10, 2, 1, 5, 5, 2], 'e:/b': [1, 1, 1, 0, 0, 0] } },
    code: { 'e:/a': { lines: 100, days: { '2026-12-01': [8, 3] } }, 'e:/b': { lines: 50, days: { '2026-12-01': [1, 0] } } },
  };
  const all = aggregateLines(stats, [], 7, new Date(2026, 11, 3));
  assert.deepEqual(all.total.all, [16, 8, 4]);
  assert.equal(all.lines, 150);
  const a = aggregateLines(stats, [], 7, new Date(2026, 11, 3), 'e:/a');
  assert.deepEqual(a.total.all, [15, 7, 3]);
  assert.deepEqual(a.total.code, [8, 3]);
  assert.equal(a.lines, 100);
  assert.deepEqual(a.projects.map(p => p.id), ['e:/a']);
});

test('aggregateLines: "all" starts at the first commit of the selected project', async () => {
  const { aggregateLines } = await import('../public/components/line-stats.js');
  const stats = {
    projects: { 'e:/a': 'E:\a', 'e:/b': 'E:\b' },
    days: { '2020-01-01': { 'e:/b': [1, 0, 1, 0, 0, 0] }, '2026-12-01': { 'e:/a': [1, 0, 1, 0, 0, 0] } },
    code: {},
  };
  assert.equal(aggregateLines(stats, [], 0, new Date(2026, 11, 3), 'e:/a').bars.length, 3);
  assert.ok(aggregateLines(stats, [], 0, new Date(2026, 11, 3)).bars.length > 3);
});
