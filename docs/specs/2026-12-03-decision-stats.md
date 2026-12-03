# Decision statistics

## Why

The developer wants to see how many decisions they take per day and per project, with a chart and the overall total.

## What counts

Only the answer lines to decision cards: a line `N. …` of a developer message whose `N` matches a decision of the
session's `data.decisions` at send time (`analyzeMessage()` of `engine/achievements/message.mjs`), minus the
"Explain in more detail" lines. Questions, plans and permissions do not count. A line that starts with the
recommended answer also counts as "followed".

## Storage

`DASH_DIR/metrics.json`, written by the engine (`engine/decision-stats.mjs`):

```json
{ "version": 1, "backfilledBefore": "2026-12-03T14:02:00.000Z",
  "projects": { "e:/app": "E:\\app" },
  "days": { "2026-12-03": { "e:/app": { "n": 14, "follows": 12 } } } }
```

- day: local date of the message;
- project: `pathKey` of the main worktree of the session's folder (`projectOf()` of `projects.mjs`), the tree's
  project id; a folder outside git (or gone) is its own project;
- `projects` keeps the path, so a project that left the tree still has a name (its folder name).

## History

Once, in the background when the engine starts (`backfilledBefore` absent): the transcripts of
`~/.claude/projects/*/*.jsonl` are read line by line. An `update_board` call with `decisions` (also the old `etat`)
sets the session's current decisions (an empty list clears them); each later developer message (not a tool result,
not a sidechain) is analysed with `analyzeMessage()`. Only messages before the start time are counted, the live
count covers the rest, so nothing is counted twice. Then `backfilledBefore` is written and it never runs again.

## Display

Tab **📊 Statistics** of the 🏆 window, right of the categories, with its period (7 d, 30 d, 90 d, all, kept in
`localStorage`): total (all time, since the first day), today, average per worked day of the period, share of followed
recommendations; daily bars stacked by project (SVG, hover: detail of the day); table per project (today, period,
total, trend). Names and colors from the tree (`projects` signal), otherwise the folder name and a palette color.
Engine route `GET /api/stats/decisions` returns the raw file; the page aggregates.

Mockup: `.claude/mockups/decisions-metriques.html` (v2).

## Lines of code

Second view of the tab (switch 🗳️ Decisions / 📝 Lines of code, `dash-stats-kind`), with Me / The others / Everyone /
Compare (`dash-stats-who`). A project selector next to the switch (`dash-stats-project`, all projects by default)
filters both views: tiles, chart and table of that project only. Mockup: `.claude/mockups/stats-lignes.html` (v2).

- **Source**: the git commits of each project (main worktree of the tree's projects and of the decision statistics),
  all branches (`rev-list --all`), without merges; added / deleted lines as `--numstat` gives them (no "modified"),
  binary files, lock files, minified files, source maps and SVG left out (`countedFile()`).
- **Me**: the author email is one of the git config `user.email` (global and of each project); the others: the rest.
- **% of the code**: of the lines of today's code (text files of the main worktree's HEAD, same exclusions), the share
  whose last change (`git blame --incremental`) falls in the period; for me, the others, and everyone in Compare.
- **Cache** `DASH_DIR/line-stats.json` (`engine/line-stats.mjs`): per project the reachable commits
  `{ hash: [day, email, added, deleted] }` (a rebased or deleted commit leaves the count) and the blame per
  `path\0blob` `[[day, email, lines]]`; only new commits and changed files are read again. "Me" is decided when the
  view is built, so a new email applies to the whole history. First reading in the background one minute after the
  engine starts (a repo of 14,000 commits and 11,600 files: about 1.5 min of commits, 20 min of blame), then again
  when the view is asked and the last reading is older than 10 minutes; the page polls every 5 s while a reading runs
  and shows its progress.
- **Route** `GET /api/stats/lines`: `{ me, running, computing: { id: { step, done, total } }, projects, errors,
  days: { day: { id: [myAdded, myDeleted, myCommits, theirAdded, theirDeleted, theirCommits] } },
  code: { id: { lines, days: { day: [mine, theirs] } } } }`.
- **Page** (`components/line-stats.js`, `aggregateLines()` tested): tiles (added, deleted, % of the code, commits;
  in Compare: % me / the others, lines touched by each, my share), chart per day (per week beyond 120 days, per month
  beyond two years): added above the axis and deleted below, or in Compare two bars (me, the others); table per
  project.
