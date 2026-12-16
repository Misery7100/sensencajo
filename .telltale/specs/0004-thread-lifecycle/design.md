# Spec 0004 — Thread lifecycle (resolve + worktree reclaim)

- **Status:** 🚧 In progress — phases 1–2 built 2026-12-16: thread resolve and archive from the command and the panel through DSH's session archive, a report of what its worktree cleanup did and why, archived state read from DSH; live smoke in DSH (§6) pending.
- **Scope:** A thread gets an end of life. `resolve` marks it done and leaves its session and
  worktree alone. `archive` archives its DSH session, which is the same archive as DSH's own
  sidebar action, and leaves worktree reclaim to DSH's archive cleanup. The thread's reply and
  the panel say whether the worktree was removed or kept, and why. It adds `thread resolve` and
  `thread archive` to the `/sensencajo` command, two owner-only POST routes, and Resolve and
  Archive buttons on the panel's thread rows. Touches `index.js`, `store.js`, `client.js` and
  the tests. It does not delete branches or run any Git removal itself. It does not unarchive
  (DSH's sidebar does that), archive a coordinator, give the coordinator a tool to close
  threads, or prune old records from `store.json`.
- **Related:** [`index.js`](../../../index.js) (`spawnThread`, `wake`, `panelState`),
  [`store.js`](../../../store.js) (command parser), [`client.js`](../../../client.js) (thread
  rows, the collapsed Archived section); DSH packages
  `@deepseek-ai/dsh-workspace` (`WorkspaceRegistry.archiveSession`, `archivedSessionIds`),
  `@deepseek-ai/dsh-experimental-worktree` (`src/archive.ts`, `src/removal.ts`,
  `cleanupOf`), `@deepseek-ai/dsh-api-session-controller` (`src/archived-session-gate.ts`);
  0002 row 1 (LOCKED hub-and-spoke), 0007 rows on the collapsed Archived section, 0008 row 7
  (thread rows) and row 12 (Copy ID).

---

## 1. Summary

Threads and their worktrees pile up: `store.json` keeps every thread, and nothing ever
removes a worktree. This spec adds two transitions. **Resolve** is a label: the thread is
done, its row moves into the card's collapsed section, and nothing else changes. **Archive**
calls DSH's own session archive. DSH then stops the session from running and, in the
background, removes the worktree the session created, but only when it is clean and unused.
The branch is always kept. Sensencajo reports what happened.

## 2. Motivation

- `spawnThread` ([`index.js:317`](../../../index.js)) creates a worktree for every thread,
  and nothing in sensencajo ever removes one. A project with daily threads grows a directory
  per thread under `<repo>/.agents/worktrees/`.
- The panel already has a collapsed "Archived (n)" section, but no thread ever lands there:
  `panelState` ([`index.js:555-556`](../../../index.js)) honours a stored `resolved` or
  `archived` state that nothing sets.

## 3. Current state

- **Thread record.** `store.data.threads[sessionId]` holds `{ projectId, dir, branch,
  worktree, baseCommit, task, createdAt, lastReportedTurn? }`. There is no `state` field; the
  panel derives `working`/`idle` from `ctx.agents.get(id)?.status`.
- **Injections.** The host injects only `agents` ([`index.js:29`](../../../index.js)) and
  reads optional services with `ctx.get(...)` (`worktrees`, `sessionController`,
  `tokenMeter`, `agentPresets`).
- **Client.** The client builds an "Archived (n)" collapsible from threads whose `state` is
  `resolved` or `archived` ([`client.js:629-682`](../../../client.js)).
- **DSH archive.** `ctx.workspaceRegistry.archiveSession(sessionId, { stopActivity? })`
  adds the id to a durable, global archive set.
  - Without `stopActivity`, a session that still runs work is refused with
    `WorkspaceActiveSessionError`, whose `activity` lists what runs (`turn`, `job`,
    `subagent`, `schedule`).
  - With `stopActivity`, that work is stopped first: a running turn is cancelled as by the
    user's stop, and queued input is discarded.
  - An archived session, and any subagent of it, cannot take a model step until it is
    unarchived (`archived-session-gate.ts`). The agent is not disposed.
  - `unarchiveSession(id)` reverses it. DSH's sidebar has Archive and Unarchive on every
    session.
- **DSH worktree reclaim** (`dsh-experimental-worktree/src/archive.ts`). On
  `workspace/session-archived`, it schedules a background attempt for the checkout the
  session created.
  - It removes the checkout (`git worktree remove`, never forced) only when all of these
    hold: the plugin's `retainOnArchive` config is false (the default); no other live session
    uses the checkout; `git status` shows no tracked changes and no untracked files.
  - Ignored files (`node_modules`, `.env`) do not count as changes, and they are deleted with
    the checkout. The branch is never deleted.
  - `ctx.worktrees.cleanupOf(sessionId, revision)` reads the attempt as `{ revision, status:
    'scheduled' | 'retained' | 'removed' | 'failed' }`. A `null` revision reads at once; a
    matching revision waits for that attempt to settle.
  - Attempts live only for the host's lifetime, and a `retained` result gives no reason.

## 4. Goals / Non-goals

**Goals:** resolve and archive a thread from the command and from the panel; reclaim a clean
worktree through DSH; say why a worktree was kept; show the archive state that DSH's sidebar
sets.

**Non-goals:** deleting branches; reclaiming a dirty worktree; unarchiving from sensencajo;
the coordinator's own lifecycle.

## 5. Design

### 5.1 Archive is DSH's archive

`thread archive <sessionId>` (grammar in row 8; routes in row 10) calls `workspaceRegistry.archiveSession` and nothing else that
changes the disk. DSH already implements this safely: it checks that the checkout is unused
and clean, never forces, and keeps the branch. A second implementation in sensencajo would
have to repeat every one of those checks. This is LOCKED (row 1), because the failure mode is
lost work.

Archived is read, not stored (row 3): a thread is archived while its id is in
`workspaceRegistry.archivedSessionIds`. A user who archives or unarchives a thread in DSH's
sidebar then sees the same state in the panel, and there is no second copy to fall out of
step. The thread record stays in `store.json`, so `nextThreadName` never hands out the same
branch name twice.

### 5.2 Resolve

Resolve stores `state: 'resolved'` on the thread record (row 4; the lean has the label clear
itself at the thread's next turn). The session and worktree are
untouched, and the row moves into the card's collapsed section.

### 5.3 Reporting what reclaim did

After archiving, the command reads `cleanupOf(sessionId, null)` and, if an attempt is
scheduled, waits on its revision for up to 10 s (row 6). The panel works from the disk, not
from `cleanupOf`, because attempts do not survive a host restart (row 12). An archived row whose
`worktree` directory no longer exists reads "worktree removed", and one whose directory still
exists reads "worktree kept".

### 5.4 Panel

Rows 9 and 12. Each open thread row gets **Resolve** and **Archive** ghost buttons with text
labels, next to Copy ID and shown the same way.
- Archive opens a confirm dialog that says what will happen: "Archive <task>? Its worktree
  is removed if it has no uncommitted changes; the branch <branch> is kept. Ignored files in
  the worktree, such as node_modules or .env, are deleted with it." The buttons are
  Cancel / Archive, plus Stop and archive while the thread is working.
- Resolved and archived rows stay in the existing collapsed section. Line 2 of an archived
  row reads `archived · worktree removed` or `archived · worktree kept`.

### 5.5 Coordinator side effects

- A turn cancelled by "stop and archive" ends like any other turn. `wake` reports it to the
  coordinator with reason `cancelled`.
- If the coordinator itself is archived (from DSH's sidebar), a follow-up to it would be
  blocked by DSH's archived-session gate and lost without a sound. `wake` therefore treats an
  archived coordinator like a missing one: it skips the report and logs once (row 11).

### Alternatives considered

- **Sensencajo removes the worktree itself** (`git worktree remove` when `git status` is
  empty). Rejected: it duplicates DSH's in-use and identity checks, races DSH's own cleanup
  when the session is archived anyway, and a mistake there loses work.
- **Store `archived` in `store.json`** (the first draft's constraint 2). Rejected: DSH's
  sidebar can archive and unarchive the same session, and a stored copy goes stale.
- **Dispose the agent on archive** (the first draft's M6b). Rejected: sensencajo does not
  keep the handle after `spawnThread` returns, DSH's own archive does not dispose either, and
  the archived-session gate already stops every model step.

## 6. Tests

Host tests in `test/sensencajo.test.js`, with a fake `workspaceRegistry` (an archive set, an
`archiveSession` that throws `WorkspaceActiveSessionError` for a running session unless
`stopActivity` is set) and a fake `worktrees.cleanupOf`. They cover:
- resolve;
- archive of an idle thread;
- archive of a working thread, without and with stop;
- a report of removed, kept with changes, kept without changes, failed, and a timeout;
- the archived state read from the set;
- the routes' owner, JSON and shape checks;
- `wake` skipping an archived coordinator.

Client tests cover the buttons, the confirm dialog's text and its working-thread variant, and
line 2 of an archived row.

Smoke in DSH:
1. Spawn two threads and dirty one.
2. Archive both.
3. The clean thread's worktree is gone and its branch remains; the dirty one is kept, and the
   reply says why.
4. Unarchive one from DSH's sidebar; the panel shows it open again.

## 7. Out of scope

- **Unarchive in sensencajo.** DSH's sidebar has it, and row 3 makes the panel follow it. A
  button is worth adding only if the sidebar hides archived threads too well.
- **Restoring a removed worktree on unarchive.** DSH's worktree plugin owns restore.
- **A coordinator tool to resolve or archive threads.** That would widen 0002's
  hub-and-spoke contract (0002 row 1), so it needs its own decision.
- **Archiving a coordinator.** That belongs to a coordinator-lifecycle spec (0003 row 9).
- **Pruning `store.json`.** Records are small; pruning would also free branch names for
  reuse.

## 8. Risks

- **Ignored files are deleted with a clean checkout.** A `.env` or a local build cache in the
  worktree goes with it. The confirm dialog says so; the command reply does not ask.
- **`retainOnArchive` is DSH config sensencajo cannot read.** When it is on, every worktree
  is kept, and the reply can only say "kept" without changes.
- **`workspaceRegistry` is an internal DSH service** and could change shape between DSH
  releases. Sensencajo reads it with `ctx.get`, and a missing service refuses archive with a
  message instead of failing at load.

## 9. Unresolved questions

None load-bearing: the owner settled rows 4–7 on 2026-12-16 (self-clearing resolve, refuse a busy thread unless stop, status and reason, command and panel). Free for implementation: the
wording of replies beyond the texts the rows give.

## 10. Decisions

The graded rows are in [`decisions.yaml`](decisions.yaml) (`telltale show 4`).

## 11. Phasing

- **P1 — host.** Commands, routes, archived state, cleanup report, `wake` skip, the
  kept/removed field in the panel state (rows 1–8, 10–12).
- **P2 — panel.** Buttons, confirm dialog, archived line 2 (row 9).
