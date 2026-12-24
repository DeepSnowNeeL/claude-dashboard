# Changelog

What changed for people who use the dashboard, newest first. The commit history has the technical detail.

## 2026-12-24

- A folder without any open session now has the Modified files, Review, Explorer and Processes tabs too: click the
  name of a worktree in the list (or of a project with a single one), or its "+". Its "New session" page shows them
  on the right, next to the History of its past sessions; the folder shown is outlined in the list.

## 2026-12-22

- Decisions can now have several answers: Claude asks them as checkboxes ("which formats to offer?"), you tick
  the ones you want, or click "As recommended" to tick Claude's picks in one go.

## 2026-12-18

- Right click on a quick reply button → Edit opens ⚙ Options → Quick replies right on that button; "Add a button"
  opens it on a new empty row.

## 2026-12-17

- The quick reply buttons under the input ("go", "commit and push"…) are yours to set in ⚙ Options → ⚡ Quick replies:
  add, delete, reorder, and give a short label to a long text (the button shows the label, sends the text). The same
  list follows you on every device. Shift+click on a button sends it right away, as if you pressed Enter.
- ⚙ Options is now a wide window: topics on the left (Display, Quick replies, Voice and dictation, then what runs on
  the PC: Sessions, Tracker, Activity reports, Updates, Remote access), one page per topic on the right, each setting
  with its explanation next to it and a tag saying whether it applies to this browser or to the whole PC. On a phone
  the topics scroll along the top.

## 2026-12-16

- `/mcp`: 🔑 Authenticate no longer goes through a terminal. It opens the server's sign-in page in your browser; once
  you approve, the server reconnects by itself in the window. From a phone, where the sign-in page ends on an error,
  paste that page's address in the field that shows up. The terminal stays available as a backup ("Through the
  terminal"), and opens by itself if the page cannot start the sign-in.
- Right click on an ended session → "Put back among the active sessions": it leaves the ended ones and comes back
  paused, without starting Claude; your next message resumes it as usual.

## 2026-12-15

- Right click on a session → "Mark as unread", as in Discord: its blue dot comes back with 1, and the "new since
  your last visit" line goes before its last item. On the session you are looking at, it stays unread until you show
  another one.

## 2026-12-10

- ⚙ Options → 🔒 Remote access: the "Several PCs behind the same router" block is gone (one PC relaying the others).
  What stays is one checkbox, "The router sends port 80 to this PC", for a PC whose HTTPS comes through another port
  of the router; a PC that had it ticked keeps working as before.
- On a phone, a photo taken with 📷 (or a file attached with 📎) no longer disappears from the input when you come back
  from the camera: the page reconnecting used to empty the attachments.
- `/login`, `/logout` and the 🔑 Authenticate button of `/mcp` work when Claude Code is not installed on its own (no
  `claude` in `~/.local/bin` nor in the PATH): they use the Claude Code that comes with the dashboard. Until now the
  terminal opened on "command not found", so an expired login could not be renewed from the page.
- On macOS, the menu bar icon is the control tower's silhouette, tinted by macOS for a light or dark bar (orange when
  a session needs you), instead of the shrunk app icon.
- On Windows, the dashboard's secret files (remote access password, engine token) stay protected when the data folder
  is given by its short 8.3 name (`C:\Users\FIRSTN~1.LAS\…`).
- Choose the tracker of one session: the New session page has a "Tracker" choice (the project's by default, or any
  profile of the installation, those composed with /tracker included), and a click on the icon before the steps of a
  session changes it later (Claude gets the new instructions as soon as the session is idle). A session launched by
  another one in the same repo keeps its tracker.
- A tracker composed with /tracker can be kept in your library without applying it to any project: it is then offered
  when you choose the tracker of a session.
- Each tracker profile has an icon (🛠️ Dev tracker, 📋 Simple tracker), shown in the header, in the tree when a session
  does not follow its project's tracker, and in ⚙ Options → 📋 Tracker, where you can change it.
- Activity reports (optional, off by default: ⚙ Options → General): a 📊 button next to ⚙ Options opens, in its own
  window, what moved across all your sessions over a day, a week or a sprint. One row per ticket (or per session
  without ticket) with one sentence on where it stands, its merge requests and its sessions; a click on a session
  shows it in the dashboard. Filter by project group or project, and click a day of the week or sprint strip to keep
  what moved that day. Sprints (length, first day, number) are set in ⚙ Options or from the ⚙ of the report. The
  report only reads: it never writes to your ticketing tool. Once on, sessions add one short sentence when something
  notable moved (a few tokens); off, nothing is recorded. Each session of the report says which tracker it worked
  with (Dev tracker, Simple tracker, one of yours).
- Ticket URL template of a project: `{key}` is replaced by the whole ticket key (`ABC-12`), for tools such as Jira or
  Linear; `{n}` still gives the number alone.

## 2026-12-09

- Ending a new session in which nothing was ever written deletes it, instead of leaving an empty session among the
  ended ones.

## 2026-12-07

- In a browser on the PC, the session counters of the app's title bar (blocked, waiting, working, unread) now show
  above the session list, as on the phone; a click opens the first session concerned.
- "Log out of this device" (access from the internet) moved from the bottom of the session list to the end of
  ⚙ Options → General.
- The "find a session" search field at the top of the session list is gone.
- In a browser or on the phone, the menu of a file path clicked in the conversation has a **Download** entry: the
  file is saved to the device instead of being displayed.

## 2026-12-03

- The achievements window has a new **Statistics** tab: how many decisions you take per day and per project
  (your answers to the decision cards), as a chart stacked by project, with the overall total, today's count, the
  average per worked day and how often you followed Claude's recommendation. Your past decisions are counted too,
  read once from the Claude Code history.
- The Statistics tab also shows your **lines of code**: lines added and deleted per day and per project from the
  git commits, for you, for the other authors, or both compared, and the share of each project's code written or
  modified during the period. The first reading of a big repository takes a few minutes in the background.
- Both statistics views can show one project only (selector next to the view switch), and the lines of code have an
  Everyone view (you and the others together).
- On the phone, a file's diff is readable: full screen, long lines wrap instead of being cut, the line numbers
  take less room, and the header shows the file name with its state under it.
- On the phone you now see where your sessions stand, as in the app's title bar on the PC: a badge on Sessions
  (red for blocked sessions, otherwise blue for unread messages), the blocked / waiting / at work / unread pills at
  the top of the session list, and a new **To see** button in the bottom bar that jumps to the next session that
  needs you (blocked first, then unread), or shows a green check when all is clear.
- On the phone, the New session page names its third button History, since that is what it shows there (the
  folder's past sessions), not a tracker.
- New session page: in a folder of the tree, the Branch choice shows right away instead of once the branches are
  read, so the Start button no longer moves down while you aim for it.

## 2026-12-02

- Many subagents at once no longer hide the conversation: on the phone their tabs fit on one row you scroll
  sideways (name and state only), on the PC they take at most three rows, then scroll.
- Send (or Queue during a turn) always sits in the same place, at the bottom right of the input: the subagent and
  shell tabs now show above the input, so one that appears no longer moves it, Stop never takes its spot when a turn
  starts, and the send buttons stay grouped on one line instead of scattering.
- A session whose subagents are still running counts as at work, not waiting, in the
  app's title bar and in the counters of a collapsed project or worktree.

## 2026-12-01

- Dictation on the PC: a 🎤 left of Send (or Ctrl+Shift+Space) records your voice and Whisper, installed on the PC
  from ⚙ Options, turns it into text at the cursor, ready to read over before sending. Free and offline; about two
  seconds for a minute of speech on an NVIDIA graphics card, a few more on the processor.
- Dictation: ⚙ Options → General → Dictation takes your own words to recognise (names, tools, jargon), given
  to Whisper with the project name, the session title and its ticket.
- Listen to Claude's answers: a ▶ button next to ⧉ reads an answer aloud, the passage being read is highlighted and
  a small bar above the input pauses it, stops it or speeds it up (up to 2.5×). Free: the phone's or computer's own voice by default, or Piper, an
  open source voice installed on the PC from ⚙ Options (it keeps reading with the phone screen locked). Engine, voice
  and speed are set per device in ⚙ Options → General.
- An ended session no longer counts as unread: the title bar, the tray icon, the taskbar badge and the session list
  stop showing its new messages.

## 2026-11-30

- Session list: a session launched by a launched session (second level under its parent) is no longer glued to the
  row above it.
- Explorer tab and editor tree: a folder that holds files next to a single subfolder no longer merges with it on one
  line, so its files show again.
- Modified files, tree layout: folders you fold stay folded when the list refreshes every 10 seconds.
- `/mcp` window: a **Reload the session** button, so an MCP server added after the session started shows up
  (same conversation, Claude Code reads its configuration again). Only the server list scrolls now: the ✕, the
  search and the button stay at the top.
- In the app on Windows, the window's title bar takes the colours of the dashboard (light or dark, with the theme)
  instead of the default Windows bar. It shows where the sessions stand (blocked, waiting, working, unread); a click
  on one of these opens the first session concerned. The minimise, maximise and close buttons stay those of Windows.

## 2026-11-27

- ⚙ Options → General has a **Text size** setting (90% to 140%, kept in each browser): the conversation and the
  text you type follow it fully, the rest of the page grows half as much, and buttons only grow with their text.
- New **Review** tab in the right panel: what the session produced as one diff, its branch compared with its base
  (uncommitted changes included), so the work can be read before any merge request exists. The merge requests /
  pull requests of the session (GitHub through `gh`, GitLab through `glab`) show there with their state, CI and a
  link to the forge; a click on a file opens the diff of the whole branch or merge request in the editor. Read only.
- Review tab: it follows where the session really worked. A session started in a repository that created a worktree
  and edited there is reviewed in that worktree (its branch, its merge request), not in the folder it was started in.
- Review tab: a guide already written shows at once, when its tab is opened and when coming back to its session,
  instead of after a few seconds; reading the diff itself is more than twice as fast. "In short" has more room:
  the scope lines and the doubts are spaced out, lists are real lists, code between backticks is shown as code.
- Review tab, **reading guide**: "Prepare the guide" asks the session to explain what it produced: what was asked,
  what was done, what it changed on top, what it did not do, its doubts, then the changes grouped by topic in reading
  order, each with what to check. From a step, the editor follows that path (step recalled above the diff, lines
  marked, "Step read, continue"); files the guide forgot are listed apart. The guide is marked outdated when the
  diff changes.
- Projects in WSL (opened as `\\wsl.localhost\<distro>\…`): their sessions now show under their project instead of
  "Terminal sessions", whatever the case of the path. Git runs there with the distribution's own git: the worktrees
  created from the terminal in WSL show with usable paths (opening a branch that has one no longer fails with
  "folder not found"), and a worktree created from the dashboard works from both Windows and WSL.
- A worktree or branch switch that fails is written with git's whole message to `~/.claude-dashboard/errors.log`.

## 2026-11-26

- "New session" has a **Branch** choice in git folders: the folder as is (default), an existing branch (opened in
  its worktree, or a new one, or checked out in the folder itself with `git switch`, with a warning when other
  sessions run there), or a new branch with its own worktree, from develop, main or any branch you pick. Branches are
  suggested as you type, main ones first. It replaces the "In a new worktree" box.
- In the list, a project with many worktrees is easier to read: ⌂ marks the main one, ⎇ a worktree on a branch
  (with the ticket read from its name) and ⊘ a detached HEAD, shown with its short commit and its folder. Only the
  main worktree and those with a session open or ended in the last 7 days stay in view; the others fold under
  "N other worktrees".
- The agents of a **workflow** (Workflow tool) now show like the other subagents: one card and one tab each, with
  what they are doing, their conversation, context and cost, live and after a restart.
- When a background subagent or command finishes, the session wakes up once: Claude Code now starts that turn by
  itself, so the dashboard no longer sends its own wake-up on top (Claude used to answer twice, the second time to
  say nothing changed). The session also shows as working during that turn.
- Sessions of a worktree that has since been removed (merged branch) stay in their project, under its ended
  sessions, instead of landing in "Terminal sessions".

## 2026-11-25

- **Reload** a session (⋯ menu next to End, or right click in the tree): Claude Code restarts on the same
  conversation, so MCP servers, settings, skills and CLAUDE.md are read again, as quitting the terminal and running
  `claude -r`. Archive moved into the same menu.
- A phone notification disappears once the session no longer waits for you (question or command answered on the PC
  or elsewhere). On iPhone, it goes away when you open the dashboard.

## 2026-11-24

- The end-of-turn line gives its duration in hours, minutes and seconds (`8 min 43 s`) instead of a raw number of
  seconds.

## 2026-11-23

- **Modified files** tab, folder tree view: a folder that only holds new files (not in the last commit) gets a 🗑 to
  delete it in one go (click twice). The files git ignores stay.
- A file with staged changes and other changes on top gets a ↩ icon: it discards only the changes not staged, back
  to the version of the index (click twice). ↶ still goes back to the last commit.
- The List / Tree choice of the file display has clearer icons: a flat list, and a list holding an indented one.

## 2026-11-21

- Your messages and Claude's answers now show the time they were sent, very discreetly under each one (the date too
  when it is not today, the full date on hover). Past conversations get it from their history.

## 2026-11-20

- In the session list, the purple line linking launched sessions to their parent now stops at the last one instead of
  running to the bottom of the group.

## 2026-11-19

- The menu of a file path has a second browser entry, **Open in browser (file://)** (on the PC): the page opens from
  the disk in your default browser, where its saved data (localStorage) works. The existing entry, now "Open in
  browser (web server)", keeps the protected preview.

## 2026-11-18

- Session categories, like GitLab labels: right click on a session → Category to tick one or several, create one
  (name, colour) or manage them. The chips show under the title and the first category colours the row. A category
  can **compact** its sessions: a single line in the list (title, status, age), still red when blocked and with the
  unread badge. The search also finds a session by its category names.

## 2026-11-17

- New **Processes** tab in the right panel (on the PC): the dev servers, builds and other processes running on the
  PC, sorted by who launched them (a dashboard session, with the command and the subagent; an editor or terminal;
  nobody anymore), with their ports, memory and age, and a Stop button that ends the whole tree. Servers forgotten
  by a finished session no longer have to be hunted down in the task manager.
- Right click on a session: "Show the parent session" and "Open ticket" (the session's own link, otherwise the
  project's ticket URL template, set in the project editor).
- A session launched by another one goes right under it in the tree (same worktree), or shows a "launched by" link;
  the parent's conversation gets a live card for it. The ticket now sits on a small line under the session title.
- Mockups: icon fonts (Font Awesome...) load again.
- Modified files: a new file opens in a single plain editor instead of a diff against an empty file.
- Updates from GitHub: when this repository has new commits (clone or fork), a discreet line under ⚙ Options lists
  the new CHANGELOG entries and starts a Claude session that merges them into your copy, keeping your changes.
  Can be turned off in ⚙ Options → General.
- Phone notifications: when a session is blocked (question, command to approve, plan) and the PC has had no keyboard
  or mouse action for 10 minutes, the phone app gets a notification; a tap opens the session. Offered once on the
  first opening on the phone, then in ⚙ Options (on/off, idle delay, test). Needs the HTTPS access; on iPhone, the
  dashboard added to the home screen.

## 2026-11-16

- New session: choose the model (list given by Claude Code); your last choice is kept. The default entry names the
  model it resolves to, and the header's model pill can be changed before the first message.
- "Not up to date" banner: after a `git pull`, tells you when the engine or the page still runs older code, with a
  Restart button. The tray menu also gets "Restart the engine" (waits until the sessions are idle).
- Subagents: API-equivalent cost on their card, banner and tab, tokens per category in the tooltip.
- Modified files: a nested repository or submodule shows as a folder instead of an error.
- Tracker panel: what waits for your answer (including the design to validate) is laid out in full in the
  conversation; the panel keeps the record.
- macOS app: the window no longer disappears after a dialog.
- Conversations started with the French build keep working with the English tracker fields.

## 2026-11-14

- Subagents: model, context gauge, tool in progress and last sentence; the session's model pill changes the model.
- New session: the permission mode of the last session started is kept for the next one.
- Options: Tracker tab, to pick the default tracker profile and one per project (Simple or Dev).
- Remote access: HTML pages opened from the phone load their images, CSS and scripts.

## 2026-11-13

- First public release.
- Permission modes as in Claude Code: auto, accept edits, plan (with a plan card to approve).
- Editor: a selection shows a Comment button instead of opening the remark field at once.
- Phone: "computer unreachable" page instead of a white screen, "Updating" screen while the page or the engine
  restarts, bigger End / Archive buttons, achievement toasts no longer cover the input.
- Remote access: a link opened from the installed app into the browser stays logged in.
- "Start with Windows" works when the app runs with `electron .`.
- Achievements: an unlock announces the milestone reached, not every threshold.
