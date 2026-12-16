# Spec 0017 — Coordinator closes its threads

- **Status:** ✅ Implemented — phase 1 built 2026-12-16 and checked live by the owner: coordinators resolve and archive their own project's threads with sensencajo_close_thread, through the owner's resolve and archive, never stopping a working thread; their protocol says when to resolve and when to archive.
- **Scope:** A coordinator-only tool, `sensencajo_close_thread`, through which a
  project's coordinator resolves or archives its own threads, and the protocol line
  telling it when. It reuses the owner's resolve and archive paths unchanged
  (`index.js::resolveThread`, `archiveThread`, spec 0004), so replies, refusals and
  DSH's worktree cleanup are the same. Touches `index.js` only (`equip`, a new tool,
  `coordinatorProtocol`). Contract changes: one new model tool; the coordinator's
  protocol section gains one rule. Not covered: unarchiving (the owner's, in DSH's
  sidebar), stopping a working thread to close it (row 5), panel or route changes,
  merging branches.
- **Related:** 0004 (thread lifecycle: row 1 LOCKED, rows 2–6, 13, 15; row 7 is
  superseded here), 0015 (protocol section §5.1, message tool §5.3, open-thread cap
  rows 8–9), 0002 row 1 (hub-and-spoke).

---

## 1. Summary

The coordinator gets `sensencajo_close_thread { thread, action }`. `resolve` marks a
thread done, which frees its slot under the open-thread cap and keeps its session and
worktree; `archive` archives its session through DSH, which removes a clean worktree
and always keeps the branch. Both run the same code as `/sensencajo thread resolve`
and `thread archive`, limited to the coordinator's own project. Its protocol gains one
rule: resolve a thread when you accept its work, archive it when nothing more will be
asked of it. The cap stops being a wall only the owner can clear.

## 2. Motivation

0015's live check filled a project's cap: five scratch threads open, every further
spawn refused with `project test-3 has 5 open threads, its cap of 5; resolve or
archive one first`. The coordinator that hit it could do neither. Only the owner can
close a thread, through the command or the panel (0004 row 7: "The coordinator gets
no tool to close threads"). Under the team-lead model the owner does not tend threads
one by one; a coordinator that cannot close what it finished stalls its project at
the cap until the owner notices.

Resolving is harmless: it changes one field and a thread reopens on its next turn.
Archiving goes through DSH, which keeps every branch and removes only a clean
worktree; the owner can unarchive from DSH's sidebar. Neither reaches past the
machine, so both fall inside what a coordinator may do. Push, merge and release stay
the owner's (0015 §5.1).

## 3. Current state

- `index.js::resolveThread(sessionId)` stores `state: 'resolved'`, refuses a running
  thread with `thread <id> is working; resolve it once its turn ends`, and replies
  `thread <id> resolved; it reopens when it starts a new turn` (0004 row 4).
- `index.js::archiveThread(sessionId, stop)` calls
  `workspaceRegistry.archiveSession(sessionId, stop ? { stopActivity: true } : {})`,
  turns DSH's busy refusal into `thread <id> is still working (<kinds>); add stop to
  stop it and archive`, answers an already archived thread with `thread <id> was
  already archived; …`, and appends the cleanup report after up to 10 s (0004 rows
  2, 5, 6, 15).
- `index.js::threadOf` finds any recorded thread, of any project; it refuses a
  coordinator id with `session <id> is a coordinator, not a thread`.
- Both are reached from `/sensencajo thread resolve|archive` and the owner-only routes
  `POST /sensencajo/thread/resolve|archive` (0004 rows 8, 10).
- `index.js::equip` registers the coordinator's tools: `spawnTool`, `memoryTool`,
  `messageTool` (0015 row 6), each disposed in the agent's cleanup.
- `index.js::messageTool` scopes a call to its project: a thread not recorded for
  the project, or removed, is refused with `<id> is not a thread of project <pid>`.
- `index.js::coordinatorProtocol` says nothing about closing threads; its sizing
  clause reads `never more than <cap> open at once`.

## 4. Goals / Non-goals

**Goals**

- A coordinator frees cap slots itself, for its own project's threads only.
- Closing by the coordinator behaves exactly as closing by the owner: same states,
  same replies, same DSH cleanup.
- The coordinator knows when to resolve and when to archive.

**Non-goals**

- Unarchiving: an archived thread is one nothing more is asked of; bringing it back
  is the owner's call, in DSH's sidebar.
- Stopping a working thread to archive it (row 5): nothing is cut off mid-commit.
- Naming the tool in the cap refusal: that text also reaches the owner's panel,
  where a tool name means nothing (row 7).
- Panel changes: a closed thread already shows as resolved or archived (row 9).

## 5. Design

### 5.1 The tool

Registered in `equip` for coordinators, beside `sensencajo_message_thread`, and
disposed with the other tools. Threads never get it.
The owner chose both actions (row 2) and no stop (row 5).

```
name: sensencajo_close_thread
parameters: { thread: string (session id), action: 'resolve' | 'archive' }
description: Close one of project <name>'s threads. resolve: mark it done; this frees
  its slot under the open-thread cap and keeps its session and worktree, and it
  reopens if it starts a new turn (for example when you message it). archive:
  archive its session in DSH, which removes its worktree if it has no uncommitted
  changes and always keeps its branch; it takes no step until the owner unarchives
  it. Only this project's threads can be closed.
```

### 5.2 Checks and replies

In order:

1. `action` not `resolve` or `archive`: `action must be resolve or archive`.
2. `thread` not recorded for the coordinator's project, or removed:
   `<thread> is not a thread of project <projectId>` (the message tool's wording; a
   coordinator id falls here too).
3. `resolve`: `resolveThread(thread)`, its reply or refusal unchanged.
4. `archive`: `archiveThread(thread, false)`, its reply unchanged, except that DSH's
   busy refusal reads `thread <id> is still working (<kinds>); wait for its report,
   or ask the owner to stop it`, since the tool has no stop (row 5).

### 5.3 The protocol rule

`coordinatorProtocol`'s Reports section gains, after the rework rule:

```
- Close what you are done with, using sensencajo_close_thread. Resolve a thread once you accept its work: that frees its slot and keeps its worktree for review. Archive it once nothing more will be asked of it (it changed no files, its work was abandoned, or the owner merged its branch): archiving keeps the branch and removes a clean worktree, and only the owner can unarchive it.
```

The sizing clause becomes `never more than <cap> open at once; resolved and archived
threads do not count`.

### 5.4 What does not change

The command, routes and panel. The cap message. 0004 row 1 (LOCKED): sensencajo
removes nothing itself; archive cleanup is DSH's. 0002 row 1: the tool reaches only
the coordinator's own threads.

## 6. Tests

Host, with the suite's fakes:

- A coordinator gets `sensencajo_close_thread` beside the other three tools, disposed
  with them; a thread gets none.
- `resolve` of its own idle thread stores `resolved` and replies as the command does;
  a running thread is refused; the cap then admits a new spawn.
- `archive` calls `archiveSession` without `stopActivity` and replies with the cleanup
  report; DSH's busy refusal reads as in §5.2; an already archived thread replies as
  the command does.
- Refused: a bad action, another project's thread, a removed thread, the coordinator
  itself, before any state changes.
- The protocol section holds the closing rule and the sizing clause.

Live: a ready-to-copy scratch prompt for a coordinator (no files changed) that spawns
two threads, resolves one, archives the other, and quotes both replies; expect the
card's `open n/N` to drop by two, one row under Resolved and one under Archived.

## 7. Out of scope

- Unarchiving, and a tool for it.
- Stopping a working thread (row 5).
- Closing threads automatically, without the coordinator deciding: a `done` report
  may still need rework.
- Merging a thread's branch: the owner's.

## 8. Risks

- **The coordinator archives a thread the owner wanted to inspect.** The branch is
  kept; the owner unarchives in DSH's sidebar and recreates the worktree from the
  branch. The rule archives only threads nothing more will be asked of.
- **The coordinator resolves too early.** The thread reopens at its next turn, and a
  message to it starts one; nothing is lost.
- **A coordinator closes threads the owner started.** They report to the same
  coordinator (0015 row 8) and are its project's threads; accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The tool and the rule.** §5.1–5.3, all rows. About an hour. Live check as
  in §6.
