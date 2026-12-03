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
