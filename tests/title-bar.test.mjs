// Title bar of the app window: which sessions each pill counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barCounts } from '../public/components/title-bar.js';

test('barCounts: blocked, waiting, working and unread sessions, in the order of the list', () => {
  const list = [
    { slug: 'a', status: 'waiting', unread: 2 },
    { slug: 'b', status: 'waiting', blocked: 'question' },
    { slug: 'c', status: 'working', busy: true, unread: 1 },
    { slug: 'd', status: 'done', unread: 3 },
    { slug: 'e', status: 'done', blocked: 'permission', busy: true },
    { slug: 'f', status: 'working' },
    { slug: 'g', status: 'waiting', runningAgents: 2 },
    { slug: 'h', status: 'waiting', runningShells: 1 },
  ];
  const slugs = c => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.map(s => s.slug)]));
  // A blocked session is not counted as waiting too; an ended one only counts for what was not read in it;
  // a turn ended with subagents still running is at work, not waiting; a background shell (a dev server) is not work
  assert.deepEqual(slugs(barCounts(list, null)), { blocked: ['b'], waiting: ['a', 'h'], working: ['c', 'g'], unread: ['a', 'c', 'd'] });
  // The displayed session is being read
  assert.deepEqual(slugs(barCounts(list, 'a')).unread, ['c', 'd']);
  assert.deepEqual(slugs(barCounts([], null)), { blocked: [], waiting: [], working: [], unread: [] });
});
