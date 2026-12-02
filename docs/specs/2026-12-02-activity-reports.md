# Activity reports

Date: 2026-12-02

## Goal

At the end of the day, or the next morning, see what moved across all the sessions: one line per subject, its ticket,
its merge requests and the sessions that worked on it, each one a click away. The same reading over a week or a
sprint, to update a board by hand. The report never writes to a ticketing tool or a forge.

Optional: off by default (⚙ Options → General). Off, nothing is recorded, the 📊 button is not shown and the sessions
get no extra instruction.

## Decisions

- **Content**: a journal the engine keeps by itself, plus one short sentence the sessions declare when something
  notable moved (`highlight` of `update_board`, 200 characters at most). No AI summary.
- **Grouped by subject**: the ticket when the session has one, the session otherwise. Never by time spent: the report
  shows no duration.
- **Three statuses**: blocked (a session of the subject waits on a card, now), done (all its sessions are ended, or
  all its merge requests are merged), in progress otherwise.
- **Periods**: day, week (first day and weekend of the computer's locale), sprint (optional: a start date, a length
  of 1 to 4 weeks and the number of the first sprint; one rhythm for all the projects). Without a start date the
  Sprint choice is not shown.
- **Layout**: day and week grouped by project, sprint grouped by status. In week and sprint the merge requests and
  the sessions of a row only show once it is unfolded. A strip shows the days of the period and how many subjects
  moved on each; a click on a day keeps the rows that moved that day (several days can be picked).
- **Filter**: by project group, then by project.
- **Separate window** (`report.html`): a named tab in a browser, a second window in the app. A click on a session
  changes the session displayed in the dashboard (`BroadcastChannel`), the report stays in place.
- **No tool imposed**: a ticket is a free key (`2680`, `PROJ-41`, `ENG-12`) and a URL, the one the session gives or
  the template of its project (`{n}` number, `{key}` whole key). The state of a merge request is read through `gh` /
  `glab` when they are there; otherwise it is a plain link and "done" relies on the sessions alone.

## Journal

`DASH_DIR/journal/YYYY-MM-DD.jsonl` (local date of the engine), one JSON line per event, written by
`engine/journal.mjs`. Each line carries what the session looked like at that moment, so the report survives
archiving, `/clear` and a removed worktree:

```json
{"at":"2026-12-01T09:05:00.000Z","slug":"n-abc","type":"step","from":"design","to":"execution",
 "title":"agent-hardening","ticket":"PROJ-41","ticketUrl":"https://…","cwd":"D:\\projects\\agent",
 "project":{"id":"d:/projects/agent","name":"agent"},"tracker":{"id":"dev","name":"Dev tracker"}}
```

| type | when | data |
| --- | --- | --- |
| `started` | session created | |
| `ended`, `resumed` | status goes to or leaves `done` | |
| `step` | `step` changes | `from`, `to` |
| `progress` | an item of `progress` becomes `done` | `label` |
| `mr` | a URL enters `mrs` | `url` |
| `highlight` | `highlight` given with a new text | `text` |
| `blocked`, `unblocked` | a card starts or stops blocking the session (checked every 20 s) | `kind` |
| `active` | first exchange of the day of a session | |
| `meta` | title or ticket changed (never displayed, keeps the snapshot current) | |

`updateBoard` is the only place a session changes: it compares before and after (`journal.changes`). A session
without ticket gets the one read in its branch name (`branchTicket`), but only in a worktree made for that branch:
the main worktree stays on one branch for weeks while its sessions deal with anything.

When the option is turned on with an empty journal, the sessions present (archived ones included) are replayed
roughly: `started` at their creation, their merge requests and `ended` at their dates (`backfill`).

A line of a session driven by the page also carries its tracker profile (`tracker`: id and name; the `/tracker`
preview, otherwise the profile of its folder). The report shows it as a small tag in the session chip: which kind of
session it was (Dev tracker, Simple tracker, a profile of yours).

## Report

`public/core/report.js` (pure, shared by the engine and the page, tested):

- `periodOf(kind, date, settings)` → `{ kind, from, to, number? }`;
- `buildReport({ period, lines, live, today, weekend, projects, groups })` → days of the period, subjects
  (`key`, `ticket`, `ticketUrl`, `title`, `project`, `group`, `sessions`, `mrs`, `days`, `events`, `fact`,
  `sessionsEnded`, `blocked`) and the projects and groups they belong to;
- `statusOf(subject, mrStates)` and `figures(subjects, mrStates)`: the state of the merge requests arrives after the
  report, the page applies it.

A subject key is the ticket (a key with letters is the same ticket in every project, a bare number belongs to its
project), otherwise the session; a session without ticket launched by another one joins the subject of its parent.

A period that contains today takes the state of the sessions as it is now; a past period takes it from the journal
(as it was at the end of the period). The state of a merge request is always the current one.

## Routes

- `GET /api/reports?period=day|week|sprint&date=YYYY-MM-DD` (engine): the report, or `{ disabled: true }`.
- `GET /api/reports/settings` (engine, from everywhere): `{ enabled, sprintStart, sprintDays, sprintNumber }`.
- `GET /api/reports/mrs?urls=[…]` (page server): state of the merge requests through `server/forge.mjs`.
- `POST /api/options` with `reports` (PC only), cleaned by `cleanReportSettings`.

## Page

`public/report.html` + `public/report.js` (its own bootstrap), `components/report/` (toolbar, period, subjects,
settings), `services/reports.js` (signals, calls, channel between the windows), `css/report.css`, dictionaries
`report`. In the dashboard: `components/report-button.js` (📊 next to ⚙ Options, shown when the option is on, and the
listener that opens the session a report asks for). Electron: IPC `open-report` (second window, placement kept in
`window.json` under `report`) and `focus-main`.
