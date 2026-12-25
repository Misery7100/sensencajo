# Spec 0050 — The next thread starts while a merge waits

- **Status:** ✅ Implemented — phase 1 built 2026-12-25: starting a thread names the open work whose scope shares files with it, and a pull request that only waits for its merge tells the coordinator when no thread is running. Seen live on forze 2026-12-25: four starts named their overlaps, and two waiting pull requests told the coordinator that no thread was running.
- **Scope:** starting a thread tells the coordinator which open work its scope
  overlaps; a pull request that only waits for the owner's merge tells it when
  nothing else is running. It touches `index.js`, `README.md` and tests.
  Contract changes: a start's reply and a settled message may gain a sentence;
  one more line in the coordinator's rules. Not covered: refusing an overlap,
  stacking a thread on an unmerged branch, a notice to the owner.
- **Related:** 0022 row 1 (a contract's scope globs) and 18 (files outside it);
  0042 (the settled message); 0026 (the cap on open threads); 0046 row 5 (a
  start's reply).

---

## 1. Summary

While the owner's merge is out, other work goes on, and two threads do not
edit the same files by accident.

## 2. Motivation

forze, 20 to 25 December 2026, 120 hours: nothing ran for 46% of the time, 68%
since 23 December. 24 pull requests that were clean waited 33 hours in total for
the merge, 9 hours for the longest. Two threads worked at once in 15% of the
minutes in which any did. The coordinator has a rule to go on in parallel
"where safe", and nothing tells it what is safe: 25 of its 155 messages to
threads were about conflicts or a base that had moved.

## 3. Current state

- A contract's `scope` holds globs from the repository's root. `matchesAny`
  matches files against them after a done report.
- The settled message of a watched pull request says what its checks and
  reviews are, not what else is going on.

## 4. Goals and non-goals

Goals: the coordinator sees an overlap when it starts a thread; an idle project
is pointed out at the moment something could start.

Non-goals: planning. What to start stays its call.

## 5. Design

### 5.1 Overlap at a start

After a thread with a scope has started, sensencajo compares its scope with
that of every other thread of the same folder that is not resolved or archived,
and of every resolved one whose branch has a followed pull request still open.
The files compared are the ones git lists in the new worktree. A file both
scopes match is an overlap. The reply ends with one sentence per overlapping
thread, three at most:

`Its scope shares 12 files with sensencajo/forze-53, such as src/a.py: expect a conflict, or let one wait for the other.`

A thread without a scope is compared with nothing.

### 5.2 Nothing else running

When a watched pull request settles with passed checks, no unresolved review
thread and no conflict, and no thread of the project is working and no start is
queued, its message ends with: `Nothing else is running. When an item is ready
that shares no files with this pull request, start it now; otherwise tell the
owner what waits for the merge.`

### 5.3 The rule

One line under Who does what: a merge that is the owner's to make is no reason
to wait.

## 6. Tests

1. Two threads whose scopes share files: the second start's reply names the
   first, the count and one file. No shared file, no scope, another folder, a
   resolved thread without a pull request: nothing.
2. The settled message ends with the sentence only when it is clean and nothing
   runs or is queued.
3. The rule's line.

## 7. Out of scope

- **Refusing an overlapping start.** Two threads may share a changelog.
- **Telling the owner that a merge waits.** DSH's own panel shows it; a notice
  outside DSH is its own subject.

## 8. Risks

- **More threads cost more at once.** The cap and the budget hold as before.
  Accepted.
- **Broad scopes overlap in everything.** The count and the example let the
  coordinator judge. Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Overlap, the idle sentence, the rule.** All of §5.
