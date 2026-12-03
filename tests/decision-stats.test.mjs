import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-stats-'));
process.env.DASH_DIR = dir;
let S;
before(async () => { S = await import('../engine/decision-stats.mjs'); });
const reset = () => { fs.rmSync(S.METRICS_FILE, { force: true }); S.reloadDecisionStats(); };

const decisions = [
  { id: 'a', recommendation: 'Yes', choices: [{ label: 'Yes', answer: 'random key ok' }, { label: 'No', answer: 'fixed key' }] },
  { id: 'b', recommendation: 'Tab', choices: [{ label: 'Tab', answer: 'in a tab' }] },
];
const project = path.join(dir, 'app');
const call = (d, at = '2026-12-01T09:00:00Z') => JSON.stringify({ type: 'assistant', timestamp: at, message: { content: [{ type: 'tool_use', name: 'mcp__dashboard__update_board', input: { state: { decisions: d } } }] } });
const user = (text, at, extra = {}) => JSON.stringify({ type: 'user', timestamp: at, cwd: project, message: { content: text }, ...extra });

test('addDecisions counts per day and project, without the explain lines', () => {
  reset();
  S.addDecisions(project, [{ n: 1, follows: true }, { n: 2, follows: false }, { n: 3, explain: true }], new Date(2026, 11, 3, 10));
  S.addDecisions(project, [{ n: 1, follows: true }], new Date(2026, 11, 3, 18));
  S.addDecisions(project, [{ n: 1, explain: true }], new Date(2026, 11, 4, 9));
  const s = S.decisionStats(), id = Object.keys(s.projects)[0];
  assert.equal(s.projects[id], project);
  assert.deepEqual(s.days['2026-12-03'][id], { n: 3, follows: 2 });
  assert.equal(s.days['2026-12-04'], undefined);
});

test('transcriptDecisions follows the decisions in force and ignores tool results, sidechains and later messages', async () => {
  const lines = [
    user('1. yes', '2026-12-01T08:00:00Z'), // no decision yet
    call(decisions),
    user('1. random key ok\n2. somewhere else\n3. no such card', '2026-12-01T09:01:00Z'),
    JSON.stringify({ type: 'user', timestamp: '2026-12-01T09:02:00Z', cwd: project, message: { content: [{ type: 'tool_result', content: '1. random key ok' }] } }),
    user('1. fixed key', '2026-12-01T09:03:00Z', { isSidechain: true }),
    user('2. explain in more detail', '2026-12-01T09:04:00Z'),
    call([]),
    user('1. random key ok', '2026-12-01T09:05:00Z'), // cleared
    call(decisions),
    user('1. fixed key', '2026-12-05T09:00:00Z'), // after the start: counted live
  ];
  const r = await S.transcriptDecisions(lines, new Date('2026-12-03T00:00:00Z'));
  assert.equal(r.length, 1);
  assert.equal(r[0].cwd, project);
  assert.deepEqual(r[0].lines, [{ n: 1, follows: true }, { n: 2, follows: false }]);
});

test('backfill runs once, before the first start, and keeps the live count', async () => {
  reset();
  const root = path.join(dir, 'transcripts');
  fs.mkdirSync(path.join(root, 'E--app'), { recursive: true });
  fs.writeFileSync(path.join(root, 'E--app', 's.jsonl'), [call(decisions), user('1. random key ok\n2. in a tab', '2026-12-01T09:01:00Z'), user('1. fixed key', '2026-12-05T09:00:00Z')].join('\n'));
  S.addDecisions(project, [{ n: 1, follows: false }], new Date(2026, 11, 5, 10)); // live, after the start
  await S.backfillDecisionStats({ now: new Date('2026-12-03T00:00:00Z'), root });
  await S.backfillDecisionStats({ now: new Date('2026-12-06T00:00:00Z'), root }); // already done
  const s = S.reloadDecisionStats(), id = Object.keys(s.projects)[0];
  assert.equal(s.backfilledBefore, '2026-12-03T00:00:00.000Z');
  assert.deepEqual(s.days['2026-12-01'][id], { n: 2, follows: 2 });
  assert.deepEqual(s.days['2026-12-05'][id], { n: 1, follows: 0 });
});
