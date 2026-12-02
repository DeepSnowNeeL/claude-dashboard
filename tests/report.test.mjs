// Activity reports: periods, journal lines gathered by subject, statuses, tickets, events of a board change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodOf, neighbourDate, isoWeek, daysOf, isDay, cleanReportSettings, buildReport, statusOf, figures } from '../public/core/report.js';
import { branchTicket, ticketKey, ticketUrlFrom } from '../public/core/ticket.js';
import { changes, snapshot } from '../engine/journal.mjs';
import { boardFields, HIGHLIGHT_MAX } from '../engine/board-fields.mjs';

test('periodOf: day, week from the first day of the locale, sprint from its start and length', () => {
  assert.deepEqual(periodOf('day', '2026-12-02'), { kind: 'day', from: '2026-12-02', to: '2026-12-02' });
  assert.deepEqual(periodOf('week', '2026-12-02'), { kind: 'week', from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(periodOf('week', '2026-12-02', { weekStart: 0 }), { kind: 'week', from: '2026-11-29', to: '2026-12-05' });
  assert.deepEqual(periodOf('week', '2026-11-30'), { kind: 'week', from: '2026-11-30', to: '2026-12-06' });
  const sprint = { sprintStart: '2026-11-09', sprintDays: 14, sprintNumber: 23 };
  assert.deepEqual(periodOf('sprint', '2026-12-02', sprint), { kind: 'sprint', from: '2026-11-23', to: '2026-12-06', number: 24 });
  assert.deepEqual(periodOf('sprint', '2026-11-09', sprint), { kind: 'sprint', from: '2026-11-09', to: '2026-11-22', number: 23 });
  assert.equal(periodOf('sprint', '2026-11-08', sprint), null, 'before the first sprint');
  assert.equal(periodOf('sprint', '2026-12-02', {}), null, 'no sprint set');
  assert.equal(periodOf('day', 'yesterday'), null);
});

test('dates: neighbours of a period, ISO week, days of a range', () => {
  const week = periodOf('week', '2026-12-02');
  assert.equal(neighbourDate(week, -1), '2026-11-29');
  assert.equal(neighbourDate(week, 1), '2026-12-07');
  assert.equal(isoWeek('2026-12-02'), 49);
  assert.equal(isoWeek('2027-01-01'), 53);
  assert.equal(isoWeek('2025-12-29'), 1);
  assert.deepEqual(daysOf('2026-02-27', '2026-03-01'), ['2026-02-27', '2026-02-28', '2026-03-01']);
  assert.equal(isDay('2026-02-30'), false);
  assert.equal(isDay('2026-02-28'), true);
});

test('cleanReportSettings: off by default, sprint values bounded', () => {
  assert.deepEqual(cleanReportSettings(), { enabled: false, sprintStart: '', sprintDays: 14, sprintNumber: 1 });
  assert.deepEqual(cleanReportSettings({ enabled: 'yes', sprintStart: '2026-13-01', sprintDays: 10, sprintNumber: -3 }), { enabled: false, sprintStart: '', sprintDays: 14, sprintNumber: 1 });
  assert.deepEqual(cleanReportSettings({ enabled: true, sprintStart: '2026-11-23', sprintDays: '21', sprintNumber: 24.4 }), { enabled: true, sprintStart: '2026-11-23', sprintDays: 21, sprintNumber: 24 });
});

test('tickets: read in a branch, cleaned, linked through the template of the project', () => {
  assert.equal(branchTicket('feature/PROJ-41-hardening'), 'PROJ-41');
  assert.equal(branchTicket('2691-export-csv'), '2691');
  assert.equal(branchTicket('main'), '');
  assert.equal(ticketKey(' #48 '), '48');
  assert.equal(ticketUrlFrom('https://git.example.com/app/-/issues/{n}', '#2680'), 'https://git.example.com/app/-/issues/2680');
  assert.equal(ticketUrlFrom('https://x.atlassian.net/browse/{key}', 'PROJ-41'), 'https://x.atlassian.net/browse/PROJ-41');
  assert.equal(ticketUrlFrom('https://git.example.com/app/-/issues/{n}', 'no-number'), null);
  assert.equal(ticketUrlFrom(null, '12'), null);
});

const P = { id: 'd:/agent', name: 'agent' };
const line = (day, time, slug, type, more = {}) => ({ day, at: `${day}T${time}:00.000Z`, slug, type, title: slug, project: P, ...more });

test('buildReport: sessions gathered by ticket, a launched session joins its parent, days worked', () => {
  const lines = [
    line('2026-11-30', '14:10', 'a', 'started', { ticket: 'PROJ-41' }),
    line('2026-12-01', '09:12', 'a', 'highlight', { ticket: 'PROJ-41', text: 'Cause found', tracker: { id: 'dev', name: 'Dev tracker' } }),
    line('2026-12-01', '11:40', 'a', 'mr', { ticket: 'PROJ-41', url: 'https://git.example.com/g/p/-/merge_requests/212' }),
    line('2026-12-01', '14:00', 'b', 'started', { ticket: 'proj-41', project: { id: 'd:/other', name: 'other' } }),
    line('2026-12-01', '15:00', 'a', 'ended', { ticket: 'PROJ-41' }),
    line('2026-12-01', '15:10', 'b', 'ended', { ticket: 'proj-41' }),
    line('2026-12-01', '16:00', 'c', 'started'),
    line('2026-12-01', '16:05', 'd', 'started', { parent: 'c' }),
    line('2026-12-01', '16:06', 'd', 'meta', { parent: 'c' }),
    line('2026-12-02', '08:00', 'e', 'active', { ticket: '2680' }),
    line('2026-12-02', '08:01', 'f', 'active', { ticket: '2680', project: { id: 'd:/other', name: 'other' } }),
  ];
  const r = buildReport({
    period: periodOf('week', '2026-12-02'), lines, today: '2026-12-09',
    projects: [{ id: 'd:/agent', name: 'Agent', color: '#3b82f6', ticketUrl: 'https://x.example.com/browse/{key}' }],
    groups: [{ id: 'g1', name: 'Work', projects: ['d:/agent'] }],
  });
  assert.deepEqual(r.subjects.map(s => s.key), ['t:PROJ-41', 's:c', 't:d:/agent:2680', 't:d:/other:2680']);
  const [ticket, plain] = r.subjects;
  assert.deepEqual(ticket.sessions.map(s => s.slug), ['a', 'b']);
  assert.deepEqual(ticket.sessions.map(s => s.tracker), [{ id: 'dev', name: 'Dev tracker' }, null]);
  assert.equal(ticket.fact, 'Cause found');
  assert.deepEqual(ticket.days, ['2026-11-30', '2026-12-01']);
  assert.deepEqual(ticket.mrs, ['https://git.example.com/g/p/-/merge_requests/212']);
  assert.equal(ticket.ticketUrl, 'https://x.example.com/browse/PROJ-41');
  assert.deepEqual(ticket.project, { id: 'd:/agent', name: 'Agent', color: '#3b82f6', icon: null });
  assert.equal(ticket.group.name, 'Work');
  assert.equal(ticket.sessionsEnded, true);
  assert.equal(ticket.endedOn, '2026-12-01');
  assert.deepEqual(ticket.events.map(e => e.type), ['started', 'highlight', 'mr', 'started', 'ended', 'ended']);
  assert.equal(ticket.events[0].session, 'a');
  assert.equal(ticket.events[0].project, undefined, 'the snapshot stays out of the events');
  assert.deepEqual(plain.sessions.map(s => s.slug), ['c', 'd']);
  assert.equal(plain.sessionsEnded, false);
  assert.deepEqual(r.days.map(d => d.subjects), [1, 2, 2, 0, 0, 0, 0]);
  assert.deepEqual(r.days.map(d => d.weekend), [false, false, false, false, false, true, true]);
  assert.equal(r.current, false);
  assert.deepEqual(r.projects.map(p => p.name), ['Agent', 'other']);
  assert.deepEqual(r.groups.map(g => g.id), ['g1']);
});

test('buildReport: the current period takes the sessions as they are now, a past one as the journal left them', () => {
  const lines = [line('2026-12-02', '09:00', 'a', 'started'), line('2026-12-02', '09:30', 'a', 'blocked', { kind: 'question' })];
  const live = { a: { title: 'export-csv', ticket: '#2691', status: 'waiting', blocked: 'question', description: 'CSV export', mrs: ['https://github.com/a/b/pull/3'], project: P } };
  const now = buildReport({ period: periodOf('day', '2026-12-02'), lines, live, today: '2026-12-02' });
  assert.equal(now.current, true);
  assert.equal(now.subjects[0].title, 'export-csv');
  assert.equal(now.subjects[0].ticket, '2691');
  assert.deepEqual(now.subjects[0].blocked, { kind: 'question', slug: 'a', since: '2026-12-02T09:30:00.000Z' });
  assert.deepEqual(now.subjects[0].mrs, ['https://github.com/a/b/pull/3']);
  assert.equal(now.subjects[0].sessions[0].open, true);
  assert.equal(statusOf(now.subjects[0]), 'blocked');
  const later = buildReport({ period: periodOf('day', '2026-12-02'), lines, live, today: '2026-12-05' });
  assert.equal(later.subjects[0].blocked, null, 'a past period does not show what blocks now');
  assert.equal(later.subjects[0].title, 'export-csv', 'but keeps the present name of the session');
  const gone = buildReport({ period: periodOf('day', '2026-12-02'), lines, today: '2026-12-05' });
  assert.equal(gone.subjects[0].sessions[0].open, false, 'archived session: no link');
});

test('statusOf and figures: done when the sessions are ended or every merge request is merged', () => {
  const s = (more) => ({ sessions: [{ slug: Math.random().toString(36) }], mrs: [], sessionsEnded: false, blocked: null, ...more });
  const merged = { 'u1': { state: 'merged' }, 'u2': { state: 'open' } };
  assert.equal(statusOf(s({ sessionsEnded: true })), 'done');
  assert.equal(statusOf(s({ mrs: ['u1'] }), merged), 'done');
  assert.equal(statusOf(s({ mrs: ['u1', 'u2'] }), merged), 'wip');
  assert.equal(statusOf(s({ mrs: ['u1'] })), 'wip', 'forge not read: the merge requests decide nothing');
  assert.equal(statusOf(s({ sessionsEnded: true, blocked: { kind: 'plan' } })), 'blocked');
  assert.deepEqual(figures([s({ sessionsEnded: true }), s({ mrs: ['u1', 'u2'] }), s({ mrs: ['u1'], blocked: { kind: 'question' } })], merged),
    { subjects: 3, done: 1, wip: 1, blocked: 1, mrs: 2, merged: 1, sessions: 3 });
});

test('changes: what a board update writes to the journal', () => {
  const before = snapshot({ step: 'design', status: 'working', title: 'x', progress: [{ label: 'A', state: 'done' }, { label: 'B', state: 'working' }], mrs: ['u1'] });
  const after = snapshot({ step: 'execution', status: 'working', title: 'x', highlight: 'Cause found', progress: [{ label: 'A', state: 'done' }, { label: 'B', state: 'done' }], mrs: ['u1', 'u2'] });
  assert.deepEqual(changes(before, after), [['step', { from: 'design', to: 'execution' }], ['progress', { label: 'B' }], ['mr', { url: 'u2' }], ['highlight', { text: 'Cause found' }]]);
  assert.deepEqual(changes(after, after), [], 'a turn that changes nothing writes nothing');
  assert.deepEqual(changes(after, { ...after, status: 'done' }), [['ended']]);
  assert.deepEqual(changes({ ...after, status: 'done' }, after), [['resumed']]);
  assert.deepEqual(changes(after, { ...after, title: 'y' }), [['meta']]);
  assert.deepEqual(changes(snapshot({}), snapshot({ step: 'framing' })), [], 'the first step of a new session is not a change');
});

test('boardFields: highlight kept as one short line', () => {
  assert.deepEqual(boardFields({ highlight: '  Cause\n found  ' }).fields, { highlight: 'Cause found' });
  assert.equal(boardFields({ highlight: 'x'.repeat(500) }).fields.highlight.length, HIGHLIGHT_MAX);
  assert.deepEqual(boardFields({ highlight: 42 }), { fields: {}, ignored: ['highlight'] });
  assert.deepEqual(boardFields({ highlight: null }).fields, { highlight: null });
});
