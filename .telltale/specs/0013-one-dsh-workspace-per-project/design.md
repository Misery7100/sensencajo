# Spec 0013 — One DSH workspace per project

- **Status:** ✅ Implemented — phases 1–2 built 2026-12-16 and checked live by the owner: each project's coordinator and new threads sit in one DSH workspace at the project's home folder, ~/.dsh/sensencajo/projects/<id>/; threads still work in their own worktrees and get the project memory; a new coordinator is pinned at the top of its group.
- **Scope:** Every session sensencajo creates for a project from now on, the
  coordinator and every thread, is born in one project home folder and joins the
  DSH workspace there, so DSH's sidebar shows each project as one group, apart from
  the owner's other sessions, and plugins that group by workspace (dsh-context) see
  one project. Threads still work in their repository's worktree: each is moved
  there with DSH's working-directory service before its worktree is made. Touches
  `index.js` (`spawnThread`, `createCoordinator`, `addProject`, `editProject`, the
  memory injection), `store.js` (`projectForCwd`, a new `projectHome`) and
  `client.js` (one read-only row in the project Settings modal). No route or
  command changes; `store.json` keeps format 1. Not covered: moving sessions created
  before this spec (DSH cannot), nesting threads under their coordinator in the
  sidebar (DSH cannot), and the coordinator protocol, done gate and cost ledger
  (their own specs).
- **Related:** 0010 rows 1–4 (workspaces today), 0002 row 15 (where the coordinator
  runs), 0011 (project rules and memory, which this folder can hold),
  [the research report](../../../reports/Sensencajo%20orchestration%20and%20cost.md)
  §"One workspace per project", and its notes
  `research_notes/Sensencajo orchestration and cost/workspaces_and_telemetry.md`.

---

## 1. Summary

A project gets a home folder, by default `~/.dsh/sensencajo/projects/<id>/`, the
folder that already holds its memory file. Its DSH workspace is made there when the
project is added. A coordinator is created with that folder as its starting folder
and stays there. A thread is created there too, then moved into its source
repository with `workingDirectory.set`, then given its worktree as today. Both join
the home folder's workspace. A live spike on 2026-12-16 showed this works end to end.

## 2. Motivation

0010 put each session into the DSH workspace at its starting folder: the
coordinator at the project's first folder, each thread at its source repository.
A project spanning three repositories therefore spreads over three sidebar groups,
each mixed with the owner's own sessions in those repositories, and dsh-context,
which groups its cross-session view by workspace title, cannot show one project's
usage. The owner wants one group per project with the coordinator and all its
threads, without forking DSH's UI.

DSH admits a session into a workspace only when the realpath of the session
header's starting folder equals the workspace's path, and the header never changes
(research notes, `dsh-workspace/lib/index.js:117-133`). A workspace may sit at any
existing directory, a repository or not. So the only way to one group per project
is to start every project session in one folder and move it to where it works.

The spike, run live on 2026-12-16 with a temporary `home=` option on
`/sensencajo thread` (not committed): a thread created with `cwd` set to
`/home/misery7100/sensencajo-home-test`, moved into `dotdash` with
`workingDirectory.set`, then given its worktree:

1. showed in the sidebar under a `sensencajo-home-test` workspace, apart from `dotdash`;
2. answered `pwd` with `…/dotdash/.agents/worktrees/sensencajo/test-4` on branch `sensencajo/test-4`;
3. was still in that worktree after DSH restarted;
4. was archived from the panel with "worktree removed".

## 3. Current state

- `index.js::spawnThread` creates a thread with `meta: { cwd: source }` (the
  project folder the thread works on), calls `worktrees.create(handle.agent, { name })`,
  stores the record, then `joinWorkspace(sessionId, source)` (0010 row 4).
- `index.js::createCoordinator` creates the coordinator with
  `meta: { cwd: project.dirs[0] }` and `joinWorkspace(sessionId, project.dirs[0])`
  (0010 row 4, 0002 row 15).
- `index.js::ensureWorkspaces` creates a workspace at each project folder on project
  add, and at each added folder on edit (0010 row 2).
- `index.js::joinWorkspace` is `(await registry.create(dir)).attachSession(sessionId)`,
  create-or-reuse, a failure only a warning (0010 rows 3–4).
- `index.js::backfillWorkspaces` attaches, at plugin start, each sensencajo session
  in no workspace at the starting folder in its stored header (0010 row 4).
- The memory injection on `agent/created` finds the project with
  `projectForCwd(store.data.projects, cwdOf(agent.session))`, where `cwdOf` is the
  session's current working directory (`index.js:61`, `index.js:80`).
  `store.js::projectForCwd` matches only the project's `dirs` and the folders under
  them.
- `store.js::memoryPath` keeps a relative memory path in
  `join(root, 'projects', project.id)`; `root` defaults to `~/.dsh/sensencajo`
  (`index.js:22`). That folder is made only when memory is first written.
- DSH: `workingDirectory.set(agent, path)` checks only that `path` is a directory,
  appends `workspace-root/change`, and adds the user notice "The working directory
  changed from "<old>" to "<new>"." (`dsh-working-directory/src/index.ts:224-262`).
  `worktrees.create` finds the repository with `git rev-parse --show-toplevel` in the
  session's current working directory, not its header (`dsh-experimental-worktree/src/index.ts:341-347`).
  Bash, the file tools, the sandbox write boundary, AGENTS.md discovery, the terminal
  and the file tree follow the working directory (research notes).

## 4. Goals / Non-goals

**Goals**

- One sidebar group per project holding its coordinator and every thread created
  from now on.
- Threads keep working in a worktree of their own repository, unchanged for the agent.
- Project memory still reaches coordinators and threads born in the home folder.

**Non-goals**

- Moving sessions created before this spec: their header is fixed, so DSH refuses
  them in any other workspace. They stay where 0010 put them.
- Nesting threads under the coordinator: DSH's sidebar has no nesting for top-level
  sessions, and hiding threads as subagents would block owner prompts to them.
- Deleting or retitling the per-folder workspaces 0010 made (0010 row 1, LOCKED).

## 5. Design

### 5.1 The project home folder

`store.js::projectHome(root, project)` returns `join(root, 'projects', project.id)`.
It is derived from the project id, which never changes, so a project's home never
moves and its sessions never strand. Where it lives is row 1 (OPEN).

`index.js::ensureHome(project)` runs `mkdir(home, { recursive: true })` and returns
the home. It runs in `addProject` and before every `agents.create` for a project.
A failure fails that add or spawn with `project <id> home folder <home> not created: <reason>`.

### 5.2 The project's workspace

`addProject` calls `ensureWorkspaces([home])` in place of `ensureWorkspaces(project.dirs)`,
and `editProject` no longer creates workspaces for added folders: a session in a
project folder is now always either the owner's own, for which DSH makes the
workspace itself, or a sensencajo session from before this spec, which keeps its
own. The warning when the home workspace cannot be created reads as 0010 row 2's:
`DSH workspace for <home> not created: <reason>`.

### 5.3 Coordinators

`createCoordinator` creates the coordinator with `meta: { cwd: home }` and joins
`home`'s workspace. Its working directory stays `home`: it delegates every write to
a thread, so a write boundary at `home` is the right one, and it reads the
repositories by absolute path. The brief (0010 row 18) is unchanged; it already
names the project's folders.

### 5.4 Threads

`spawnThread` creates the thread with `meta: { cwd: home }`, then, before
`worktrees.create`, calls `ctx.get('workingDirectory').set(handle.agent, source)`.
A failure of `set` fails the spawn the same way a failed `worktrees.create` does: the
record is dropped and the session disposed. After the worktree exists and the
record is stored, the thread joins `home`'s workspace, before its task is sent
(0010 row 4's order). The thread record is unchanged: `dir` stays the source folder.

The thread's history gains DSH's working-directory notice before its task. It is
DSH's own message and costs a few tokens.

### 5.5 Memory and project lookup

`projectForCwd` also matches a project's home folder and folders under it, so the
memory injection on `agent/created`, which runs while a new session is still in its
starting folder, finds the project for sessions born in `home`. A home is never a
project folder, so a match on `home` is never ambiguous; a folder under both a
project folder and another project's home cannot occur, as homes live in
sensencajo's data folder.

### 5.6 Sessions from before this spec

Untouched. `backfillWorkspaces` still attaches an unattached session at its header's
starting folder, which for a new session is `home`, so the same pass serves both.

### 5.7 The Settings modal

The project Settings modal's Project group shows "Project folder" with the home path
as text and the hint "Its DSH workspace holds the project's coordinator and threads."

### 5.8 Pinning the coordinator (P2)

The owner asked, after P1's live check, for the coordinator to lead its project's
sidebar group. DSH keeps one registry-wide pin set, and a pinned row leads its
workspace section (`dsh-client-ui-workspace/src/client/tree.ts:74`); plugins reach it
through `workspaceRegistry.pinSession(sessionId)`, which needs a live or stored,
unarchived session (`dsh-workspace/src/index.ts:573-589`). Archiving a session drops
its pin (`dsh-workspace/src/index.ts:486`).

- `createCoordinator` pins the coordinator right after it joins the home workspace,
  before its brief. A refused pin is a warning in the host log; the coordinator still
  starts.
- Project unarchive pins the coordinator it unarchives, since its archive dropped the
  pin.
- Nothing else pins: not plugin start, not a coordinator made before P2, not one the
  owner unpinned. The owner's unpin stands.

## 6. Tests

Host, with the fake agents and registry the suite has:

- a thread spawn creates the session with `meta.cwd` equal to the home, calls
  `workingDirectory.set` with the source folder before `worktrees.create`, and joins
  the home workspace; a failing `set` leaves no record and disposes the session;
- a coordinator is created at and joins the home;
- project add creates the home folder and its workspace, and no workspace at the
  project's folders; edit adding a folder creates no workspace;
- memory is injected into a session whose working directory is the home;
- `projectForCwd` matches the home and a folder under it.

Client: the Settings modal shows the Project folder row with the path.

P2: a new coordinator is pinned after it joins the home workspace and before its
brief; a refused pin warns and the coordinator still starts; project unarchive pins
the coordinator it unarchives; plugin start pins nothing.

Live, in DSH: start a coordinator and a thread for a two-folder project; both show
under the project's workspace; the thread commits a file in its worktree (the spike
only ran `pwd` and `git status`, so a write under the sandbox is still unchecked);
both got the project memory.

## 7. Out of scope

- A project home the owner chooses per project: a second path to validate and keep
  stable. Row 1 decides it.
- Putting project rules in `home/AGENTS.md`, which DSH would load for the
  coordinator because `home` is not a repository: 0011 decides where rules live.
- Re-placing a resumed thread whose worktree is gone: DSH moves it back to its
  header's folder, now `home` instead of its repository. An archived thread's work
  is over; unarchiving one in DSH and prompting it is rare.

## 8. Risks

- **A plugin that reads the header's folder, not the working directory, sees `home`.**
  The session list shows `home` as every new session's folder, and a third-party tool
  that ignores the working directory runs there. The spike saw `rtk_run` start in
  `/home/misery7100`, the DSH launch folder, before and after this change, so that
  tool already ignores both. Accepted.
- **The sandbox might not let a thread write in its worktree when the header is `home`.**
  The research notes say the write boundary follows the working directory; the live
  check in §6 confirms it before Implemented.
- **Two groups per project for a while.** Sessions from before stay in the per-folder
  groups until archived. Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Home folder and its workspace.** Everything in §5, rows 1–8, with the tests
  in §6. Waits on row 1.
- **P2 — Pinned coordinator.** §5.8, rows 9–11, with P2's tests in §6. Live: start a
  coordinator and see it lead its project's group.
