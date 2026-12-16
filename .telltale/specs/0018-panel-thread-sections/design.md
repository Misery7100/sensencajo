# Spec 0018 — Panel thread sections

- **Status:** ✅ Implemented — phase 1 built 2026-12-17 and checked live by the owner: open threads, then Resolved (n), then Kept worktrees (n) only for archived threads whose worktree DSH kept; the hint shows only when nothing is open or resolved.
- **Scope:** How a project card lists closed threads. Resolved threads get their own
  collapsed section; archived threads leave the card, except those whose worktree
  DSH kept; the empty-list hint shows only when nothing is open or resolved. Touches
  `client.js` only (`Project`, `Thread`, strings). No contract changes: the host's
  state already carries each thread's state and `worktreeKept`. Not covered: the
  page caption's counts, the thread row's actions (0004 row 9), DSH's sidebar.
- **Related:** 0007 rows 29–30 (superseded here), 0004 rows 3, 4, 9, 12, 13, 0017
  (the coordinator archives finished threads, so archived rows pile up).

---

## 1. Summary

A card shows its open threads, then a collapsed **Resolved (n)**, then, only when
there are any, a collapsed **Kept worktrees (n)** listing archived threads whose
worktree still exists on disk, with its path. Other archived threads are left out:
DSH's sidebar keeps them. The hint reads "No open threads. Start one with New thread."
and shows only when the card has no open and no resolved thread.

## 2. Motivation

Since 0017 the coordinator archives every finished thread. The owner's test project
showed one resolved thread among eleven archived ones under a single **Archived (12)**
toggle, sorted together, and "No threads yet. Start one with New thread." above it
although twelve threads existed. 0007 rows 29–30 put resolved and archived threads
under one toggle and never leave any out. A resolved thread is one the owner may still
archive; an archived one with its worktree removed needs nothing more; one whose
worktree DSH kept holds uncommitted work and needs a decision.

## 3. Current state

- `client.js::Project` splits `project.threads` into `threads` (open) and `archived`
  (`ARCHIVED = new Set(['resolved', 'archived'])`), shows `noThreads` when no thread
  is open, then `Collapsible` **Archived (n)** with both kinds by `createdAt`.
- `client.js::Thread` puts `worktree kept` or `worktree removed` first in an archived
  row's meta; resolved rows keep their Archive button (0004 row 9).
- `index.js::panelState` gives each thread `state` (`archived` from DSH's archive set,
  `resolved` from the record) and, when archived, `worktreeKept` from `existsSync`
  (0004 rows 3, 12, 13).

## 4. Goals / Non-goals

**Goals**

- Resolved threads apart from archived ones.
- Archived threads off the card unless their worktree is still on disk.
- No empty hint while open or resolved threads exist.

**Non-goals**

- Changing the host's state or counts: the client filters what it already gets.
- A way to delete a kept worktree from the panel: 0004 row 1 (LOCKED) keeps removal
  with DSH.

## 5. Design

Order on a card: coordinator row, open threads (the existing collapsed list),
**Resolved (n)** (collapsed, only when n > 0), **Kept worktrees (n)** (collapsed,
only when n > 0). Within each, newest first, as now. A kept row's meta reads
`worktree kept`, then its worktree path, then its branch and model. The hint, when
the card has no open and no resolved thread: "No open threads. Start one with New
thread." Both new toggles start collapsed each time the panel opens, as 0007 row 29
has the others.

## 6. Tests

Client, with the suite's hook runtime: a card with open, resolved, archived-removed
and archived-kept threads shows the open list, **Resolved (1)** with the resolved row
and its Archive button, **Kept worktrees (1)** with the path, and no archived-removed
row; a card with only archived-removed threads shows the hint; one with a resolved
thread and nothing open shows no hint.

Live: a ready-to-copy scratch prompt; the test project's card then shows the hint,
no Archived toggle, and the resolved thread under **Resolved (1)**.

## 7. Out of scope

- Showing archived threads anywhere in the panel other than kept worktrees.
- Unarchiving from the panel.

## 8. Risks

- **An archived thread vanishes from the card.** Intended; DSH's sidebar lists it,
  and a kept worktree stays visible.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Sections and hint.** §5, all rows. About 30 minutes.
