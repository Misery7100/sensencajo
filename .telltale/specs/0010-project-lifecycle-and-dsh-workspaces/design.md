# Spec 0010 — Project lifecycle and DSH workspaces

- **Status:** ✅ Implemented — phases 1–4 built 2026-12-16 and checked live by the owner: sensencajo's sessions join DSH's workspace for their folder (new ones at spawn, older ones at plugin start); projects can be archived, unarchived and deleted from the command and the panel; a card without a coordinator can start one, which records its model and gets a brief, so DSH shows it on that model. Depends on 0001, 0002, 0004, 0008.
- **Scope:** Sessions sensencajo creates join DSH's workspace for their folder, a new
  project creates or reuses a workspace for each of its folders, and a project can be
  archived, unarchived and deleted from the panel as well as the command. Touches
  `index.js` (`addProject`, `editProject`, `spawnThread`, `createCoordinator`,
  `removeProject`, `panelState`, routes), `store.js` (command grammar), `client.js` (the
  Settings modal, an archived section, a delete dialog), the tests. Adds one optional
  field to a stored project (`archivedAt`). No new host services.
- **Related:** `dsh-workspace` (`workspaceRegistry.create`, `resolveByPath`,
  `Workspace.attachSession`, `archiveSession`, `archiveAllSessions`); DSH's own session
  creation, which attaches every session it creates
  (`dsh-api-session-controller/src/commands.ts:148`, `dsh-schedule/src/runtime.ts:519`);
  0001 row 9 (no built-in reimplemented), 0004 (thread archive, row 1: sensencajo deletes
  no worktree), 0008 (the panel cards and dialogs). Prior art: `@kangyishuai/dsh-projects`
  (pause, archive, delete).

---

## 1. Summary

Every coordinator and thread sensencajo starts is attached to DSH's workspace for its
folder, so it shows in DSH's sidebar under that folder and opens like any other session.
Adding a project creates or reuses a workspace for each of its folders. A project can be
archived (it moves to a collapsed section and starts nothing new) and unarchived, and it
can be deleted from the panel after a confirmation; deleting keeps every session,
worktree, branch, memory file and workspace.

## 2. Motivation

- The owner reported that a new coordinator "is somewhere but I can't locate and open
  it", and that a coordinator or thread started for a new project is "detached from any
  workspace so nothing can start". DSH lists a session under a workspace only when
  something calls `Workspace.attachSession` for it. DSH's own session creation does so
  right after creating the session (`dsh-api-session-controller/src/commands.ts:148`;
  schedules do the same at `dsh-schedule/src/runtime.ts:519`). sensencajo creates
  sessions with `ctx.agents.create` (index.js:350, index.js:401) and never attaches them.
- A project can only be removed with `/sensencajo project rm`; the panel has no way to
  remove one, and nothing can put a finished project away without deleting it.
- `removeProject` (index.js:267) deletes the project record but leaves its thread
  records in `store.data.threads`. A project re-added under the same name gets the same
  id (`slugify`), so the old threads reappear on its card.

## 3. Current state

- `addProject` (index.js:80) and `editProject` (index.js:184) store canonical folders
  from `checkedDirs` (index.js:170); neither touches `workspaceRegistry`.
- The coordinator is created with `meta.cwd: project.dirs[0]` (index.js:403); a thread
  with `meta.cwd: source`, one of the project's folders (index.js:352), and
  `worktrees.create` then moves its working directory into the worktree (index.js:355).
  A session's stored header keeps the `cwd` it was created with.
- `Workspace.attachSession(id)` refuses a session whose stored header `cwd` does not
  resolve to the workspace's path exactly (`dsh-workspace/src/entity.ts:123-160`).
  `workspaceRegistry.create(path)` returns the existing workspace for a canonical path or
  creates one (`dsh-workspace/src/index.ts:341`). `resolveByPath(path)` returns one
  without creating.
- `workspaceRegistry.archiveAllSessions(workspaceId)` archives every session in a
  workspace, including sessions sensencajo did not create (`dsh-workspace/src/index.ts:506`).
- 0004 already reads the archive set (`archivedIds`, index.js:582) and archives one
  thread with `archiveSession` (index.js:600-612).
- `removeProject` (index.js:267) deletes `store.data.projects[id]` only; the reply says
  "its threads' sessions and worktrees are left in place".

## 4. Goals / Non-goals

**Goals**

- A coordinator or thread created by sensencajo appears in DSH's sidebar under its
  folder's workspace and opens from there.
- Sessions created before this spec are attached once, when the plugin starts.
- A project can be archived, unarchived and deleted from the panel and the command.

**Non-goals**

- Pausing a project (blocking spawns while it stays listed): archive covers putting it
  away; a pause waits until budgets (0006) give it a reason.
- Removing or retitling DSH workspaces: a workspace may hold the owner's other sessions.
- Deleting sessions, worktrees, branches or memory files on project delete.

## 5. Design

### 5.1 Workspaces for a project's folders

`addProject` calls `workspaceRegistry.create(dir)` for each folder after storing the
project. `editProject` does the same for each folder it adds. `create` is
create-or-reuse, so a folder that already has a workspace keeps it with its title and
order. A failure is logged as a warning and named in the reply
(`project <id> added; DSH workspace for <dir> not created: <reason>`); the project is
stored either way. Without the `workspaceRegistry` service nothing is attempted.

### 5.2 Attaching sessions

Right after `agents.create` returns, `createCoordinator` and `spawnThread` attach the new
session to the workspace at its creation `cwd` (`project.dirs[0]`, or the thread's source
folder), as DSH's session controller does. A missing workspace is created first with `workspaceRegistry.create` (row 3). An
attach failure is logged as a warning and does not fail the spawn: the session works, it
is only missing from the sidebar.

### 5.3 Backfill at start

When the plugin starts, each project's coordinator and each thread record whose session
is not in any workspace's `sessionIds` is attached the same way. Sessions whose header is
gone are skipped. This runs once per start, after the store loads.

### 5.4 Archive and unarchive

A stored project gains `archivedAt` (ISO time). Archiving sets it; unarchiving deletes
it. An archived project:

- is listed in a collapsed `Archived projects (<n>)` section at the end of the panel,
  its card showing only `Unarchive` and `Settings`;
- refuses new threads (`project <id> is archived; unarchive it first`) from the panel,
  the command and its coordinator's spawn tool, and refuses `project coordinator`;
- keeps its memory, settings and thread records.

Archiving also archives its coordinator and each thread not yet archived, one by one
with `archiveSession` (row 6). A working session is refused as in 0004 row 5; the archive
dialog then offers `Stop and archive`, and the project is archived only once every
session is.

### 5.5 Delete

`Delete project` opens a dialog: `Delete <name>? Its sessions, worktrees, branches,
memory file and DSH workspaces are kept; only sensencajo forgets the project.` with
`Cancel` and a destructive `Delete`. It calls the same `removeProject` as
`/sensencajo project rm`, which now also drops the project's thread records, so a
project re-added under the same name starts with no threads. Its memory file stays on
disk, so a re-added project with the same id reads it again.

### 5.6 Commands and routes

- `/sensencajo project archive <projectId>` and `/sensencajo project unarchive <projectId>`;
  `project rm` stays.
- `POST /sensencajo/project/archive` takes `{ projectId, archived }` (`archived` a
  boolean); `POST /sensencajo/project/delete` takes `{ projectId }`. Both are owner-only
  JSON routes like 0007's, and ignore other keys like 0004's.

### 5.7 Where the buttons go

The Settings modal of a project gets a footer row, left of `Cancel`/`Save`:
`Archive project` (or `Unarchive project`) and a destructive `Delete project`. The card
header keeps `New thread` and `Settings` only.

### 5.8 Starting a coordinator from the panel

A card whose project has no coordinator shows `No coordinator: thread results are not
reported.` with a `Start coordinator` button beside it (not on an archived project). The
button posts `POST /sensencajo/project/coordinator` `{ projectId }`, which runs the same
`createCoordinator` as `/sensencajo project coordinator <projectId>` with no options: the
coordinator uses the coordinator model the Settings modal stored, or the project's
defaults. Started from the panel, it has no `parentSession`, like a thread started there.
The new Coordinator row then opens it as any row does.

Adding a project does not start a coordinator. Coordinators stay opt-in (0002 row 6): a
project without one runs threads that report to no one, and a coordinator started for
every project would be a session in DSH's sidebar the owner did not ask for. Rejected:
starting one on add, or a `Start a coordinator` checkbox in the Add project dialog; the
button covers new and existing projects alike.

### 5.9 A coordinator starts visible, on its model

The owner's live check of P3 found two things. DSH's model picker shows a session's
recorded selection (`modelSelection.next`) or, with none, the owner's last-used model; a
session sensencajo created on an explicit model recorded none, so a coordinator set to
one model showed another, and a resumed one would run on DSH's default. And DSH hides a
session that has never started a turn: a new coordinator was missing from the sidebar
and opened as an empty composer.

So a session sensencajo creates on an explicit model records it in its setup, before
publication, with `agent.model.select`, as DSH's session controller records a preset;
it is never saved as DSH's default. And a new coordinator gets one brief as its first
message, which tells it its role and starts its first turn on its own model.

## 6. Tests

- Host: `project add` calls `workspaceRegistry.create` for each folder; a refusal is in
  the reply and the project is stored.
- Host: a spawned thread and a created coordinator are attached to the workspace at
  their creation folder; an attach failure leaves the spawn successful.
- Host: on start, an unattached coordinator and thread are attached; attached ones are
  not attached again.
- Host: an archived project refuses spawns and coordinator creation; unarchive restores.
- Host: `project rm` drops the project's thread records; a re-added project lists none.
- Client: the archived section, the Settings modal buttons, the delete dialog text.
- Live: a new project's coordinator shows under its folder in DSH's sidebar and opens.

## 7. Out of scope

- A per-project workspace title or icon: DSH titles a new workspace after its folder.
- Moving sessions between workspaces when a project's folders change: an existing
  session stays where it was attached.

## 8. Risks

- `create` adds a workspace for every folder of every project to DSH's sidebar, which
  the owner may not want for a folder they never open directly. Accepted: it is what DSH
  does when a session starts in a folder, and the owner can remove it in DSH.
- A workspace the owner removed comes back on the next spawn (row 3). Accepted: a
  detached session is the bug this spec fixes.
- `archiveAllSessions` would archive the owner's own sessions in that folder; row 1
  forbids it.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — workspaces.** §5.1–5.3: create on add and edit, attach on create, backfill at
  start. Rows 1–4. Fixes the detached sessions on its own.
- **P2 — archive and delete.** §5.4–5.7: the record field, the commands and routes, the
  panel. Rows 5–10.
- **P3 — Start coordinator.** §5.8: the route and the card's button. Rows 14–16.
- **P4 — coordinator starts visible.** §5.9: the recorded model and the brief. Rows 17–18.
