# Spec 0042 — A watched pull request is followed until it merges

- **Status:** 🚧 In progress — phase 1 built 2026-12-22: one call follows a pull request until it merges or closes, telling the coordinator each settled change once and naming the merged branch's thread; a merge seen at a bad moment is still told, and stored watches survive a DSH restart. Next: the owner's live check on forze, with U3's pull request.
- **Scope:** A pull request watch (0038) ends with its first report, even when
  that report says only that the checks are done. The owner merges later, and
  nobody hears. The watch now lasts until the pull request merges or closes.

  It touches:
  - `index.js`: the watch tool's texts, the coordinator's rule about it, what a
    look at a snapshot reports and keeps, the rollover brief's line.
  - tests.

  Contract changes:
  - `project.prWaits[url]` gains `told` and `since`, and stays after a report
    until the pull request merges or closes.
  - The report's text gains a last sentence.

  Not covered:
  - Archiving a thread on merge without the coordinator.
  - Watching a pull request nobody asked to watch.
- **Related:**
  - 0038 (pull request waits), whose rows 1, 2, 4, 6 and 10 it changes.
  - 0041 row 5 (the brief's line) and row 6 (the card's count).
  - 0005 (rounds for pull requests sensencajo opened), unchanged.

---

## 1. Summary

One call of `sensencajo_watch_pull_request` follows a pull request until it
merges or closes. sensencajo tells the coordinator when it settles, again when
something about it changed and settled, once when it does not settle in 2
hours, and when it merges or closes, naming the thread whose branch it was.
The same state is never told twice.

## 2. Motivation

Read from forze's coordinators, 2026-12-21 and 22 (local time):

- **The re-armed watch ate itself.** #1209 settled green at 00:24:48. The
  coordinator called the tool again at 00:24:55 to catch the merge. The pull
  request was still settled, so the new watch reported the same thing at
  00:24:59 and ended. The coordinator wrote "Watcher stays armed". #1208 and
  #1210 went the same way by 01:01:53.
- **A new commit was not followed.** #1208 got a commit at about 01:11; its
  watch had ended, and the coordinator wrote "watcher will report".
- **The merges were not heard.** The three merged at 01:44:57, 01:45:49 and
  02:30:34. No watch was stored, so the restart at 01:43 had none to restore,
  and the work queued behind #1209 did not start.
- **It was not new.** Of 9 watched pull requests that merged, 5 merges were
  never reported (#1201, #1204, #1208, #1209, #1210). 4 of 23 reports repeated
  the one before word for word, each costing a turn.

## 3. Current state

- `watchTool` stores `project.prWaits[url] = { at }` and starts `waitOn`, which
  calls `forge.watch(ref, listener)`.
- `lookAtWait` reports merged, closed, settled (checks not pending, no update
  for 5 minutes) or 2 hours passed, whichever is first, then deletes the entry
  and stops the watch (0038 rows 2-4).
- DSH's forge polls an open pull request whose checks are done every 60 s, one
  with checks running every 15 s, and a merged one not at all.
- `ChangeRequestSnapshot` names `headBranch`; a thread's `branch` is stored.

## 4. Goals / Non-goals

**Goals**

- A merge or close of a watched pull request always reaches the coordinator.
- A new commit, check result, review or review thread is told once it settles.
- No report repeats the last one.

**Non-goals**

- **Archiving on merge.** The report names the thread; the coordinator archives
  it, since it may still have a question for it.
- **Watching every pull request a thread opens.** The coordinator's rules tell
  it to call the tool; one call is now enough.
- **Ending a watch by hand.** It ends when the pull request does.

## 5. Design

### 5.1 What a look does

At each snapshot, in this order:

1. Merged or closed: report, delete the entry, stop the watch.
2. Settled (0038 row 2's test): report unless `told` names this same state.
3. Not settled for 2 hours: report unless `told` names this same state.

The state is the head commit, the checks' outcome, the count of unresolved
review threads, the review decision, and whether it conflicts with its base.
`mergeability` 'unknown' is left out: the host reports it for a moment while it
computes, and it is no news. After a report that is handed over, the entry
keeps the state in `told`.

### 5.2 The 2 hours

They run while the pull request is not settled: from the call for the first
time, and from the first unsettled snapshot after a settled one later. So a
commit pushed the next morning does not read as 2 hours late at once.

### 5.3 Stored waits

An entry stored before this spec is `{ at }`. It has no `told`, so its next
settled state is reported, as before.

## 6. Tests

1. A settled report keeps the watch and the entry; the same state again, or
   mergeability going unknown and back, says nothing.
2. Each of a new head, another checks outcome, another count of review threads,
   another review decision and a conflict is told once it settles.
3. A merge after a settled report is told, names the thread and ends the watch;
   an archived or removed thread is not named.
4. The 2 hours: told once; a commit long after a settled report starts its own.
5. A call for a watched pull request says so and starts nothing; after a reload
   a told state is not told again, and a merge is.
6. A failed send leaves `told` as it was, so the next poll tries again.

## 7. Alternatives considered

- **Keep one report per call, and ignore a settled state already told.** The
  coordinator must then call again after each report, and after each push. It
  forgot after #1208's push.
- **A separate wait for the merge.** Two tools for one pull request, and the
  same thing to forget.

## 8. Risks

- **A pull request left open for weeks is polled once a minute.** One request a
  minute per open pull request; DSH batches those of one host.
- **More reports.** A busy review tells each settled change. Five quiet minutes
  come first, so a burst is one report.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1:** all of it.
