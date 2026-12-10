# Tracker per session, and an icon per tracker profile

2026-12-02. Follows `2026-10-30-customizable-tracker.md`.

## Why

The tracker profile is chosen per project only: `profileOf(dir)` takes the first file found (installation's choice for
the repo > `.claude/tracker.json` > installation default > Simple tracker). A session sometimes is not the kind of work
its repo usually hosts: a servers check ("Infra check" profile) started in a repo set to "Dev tracker", for example.
The developer wants to choose the tracker of one session, and to recognise a profile at a glance by its icon, as
projects have theirs.

## What it does

- **New session page**: a "Tracker" select under the permission mode and the model. First choice "Project tracker
  (<icon> <name>)" (the profile of the folder, default, back at each opening: it depends on the folder, it is not kept
  in the browser), then the built-in profiles, then the full profiles composed with `/tracker` known to the
  installation, each with where it is saved.
- **Header**: a pill with the profile's icon before the steps, always. Tooltip: name and origin ("project tracker",
  "chosen for this session", "/tracker preview"). Click: the same list as a menu; choosing reloads the session so that
  Claude gets the new instructions (right away when nothing runs; otherwise as soon as the turn, its subagents and
  background shells are over). A paused or ended session is not reloaded: the instructions are read when it resumes.
  The panel and the steps follow at once.
- **Tree**: the icon at the end of the title line, only when the session's profile differs from its folder's.
- **⚙ Options → 📋 Tracker**: a "Profiles and icons" table, one emoji field per profile, "default: <icon>" to go back
  to the profile's own icon; the icon also shows before the names of the existing selects.
- **`launch_session`**: optional `tracker` (profile id). Without it, the launched session inherits the parent's choice
  when both are in the same repo (same main worktree); otherwise it takes its folder's profile.
- **`set_tracker`**: new scope `library` (a full profile kept in the installation's library, offered to the sessions,
  applied to no project: saving a profile no longer has to apply it somewhere), new scope `session` (the profile, or a profile id, becomes this session's choice; `null` goes back
  to the project's). `list_trackers` returns the session's profile and the available ones.

## Profiles offered

`availableProfiles(dir)` of `trackers.mjs`: the built-in profiles (`trackers/*.json`), then the full profiles found in
the **library** (`~/.claude-dashboard/trackers/<id>.json`: profiles kept to be chosen for a session, applied to no
project, written by `set_tracker` scope `library`), `~/.claude-dashboard/tracker.json`, every `~/.claude-dashboard/trackers/repos/<repo>.json` and the
`.claude/tracker.json` of the repo of `dir`. A file holding a reference `{ "profile": "dev" }` adds nothing. Deduplicated
by id (first found wins). Each entry: `{ id, name, description, icon, origin: built-in | installation | install-repo |
repo | library, where }` (`where`: the repo name for `install-repo` / `repo`).

## Data

- Session JSON: `trackerChoice`, same shape as a tracker file: `{ "profile": "<built-in id>" }` (a reference, follows
  the updates of the app) or a full profile (a copy: it no longer moves if its source file changes or disappears).
  Engine key (`ENGINE_KEYS`, `RESERVED_KEYS`), kept on `/clear` (`KEPT_ON_CLEAR`), archived with the session.
- Profile: optional `icon` (an emoji, 1 to 16 UTF-16 units). Built-in: `dev` 🛠️, `simple` 📋.
- Installation: `~/.claude-dashboard/tracker-icons.json` `{ "<profile id>": "<emoji>" }`, override of the icon of
  any profile (built-in ones and those versioned in a repo included).
- Icon of a profile (`iconOf`): override > `icon` of the profile > 📋.

## Resolution

`trackerOfSession(data)` of `trackers.mjs` is the only resolution of a session's profile: `/tracker` preview
(`trackerPreview`) > `trackerChoice` > `profileOf(data.cwd)`. Returns `{ profile, source, file?, icon }`, `source` =
`preview` | `session` | the sources of `profileOf`. Used by the driver (instructions at query start), the session GET
(panel, header steps), the archiving and `list_trackers`.

## Routes

- `POST /api/sessions` accepts `tracker` (profile id, absent = project's).
- `POST /api/sessions/:slug/tracker` `{ id }` (`null` = project's): saves the choice, broadcasts, reloads the session
  as above (`pendingReloads`, checked every 2 s, like the deferred engine stop).
- `GET /api/tracker-profiles?dir=`: the list of the selects, allowed from everywhere (only names, icons and origins).
- `POST /api/trackers/icon` `{ id, icon }` (empty = back to the profile's): PC only, like `/api/trackers`.
- The list (`summarize`) carries `trackerIcon` and `trackerName` only when the session's profile differs from its
  folder's.

## After the activity reports PR

`trackerOf(data)` of `engine/journal.mjs` should call `trackerOfSession(data)` and record the icon too.
