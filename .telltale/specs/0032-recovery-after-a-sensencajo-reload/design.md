# Spec 0032 — Recovery after a sensencajo reload

- **Status:** 🚧 In progress — phase 1 built 2026-12-20, with a fix the same day for turns a kill leaves without an end: at start sensencajo resumes each open thread and current coordinator whose last turn a reload or kill cut off, and passes on to the current coordinator or the thread what a subagent that outlived the reload ended with. Next: the owner's live check after the DSH restart (forze-10 and forze-11 resumed).
- **Scope:** Two fixes from dogfooding on forze (2026-12-20, 19:55), when sensencajo
  reloaded inside a running DSH.
  - Every session sensencajo creates is disposed with it. A thread or coordinator in
    the middle of a turn ends with `aborted: disposed`, nothing reports that turn, and
    the session stays idle with nobody waiting on it.
  - A subagent that outlives the reload finishes into nowhere. DSH drops its result
    because the agent it was started from no longer exists, so a coordinator or thread
    waits for an answer that never comes.

  It touches `index.js` only (one startup pass, one in-memory set and one minute
  check), with tests. A thread record gains `resumedTurn` and a project gains
  `coordinatorResumedTurn`. No route, event type or Settings field is added.

  Not covered: subagents a full DSH restart stops (0031 rows 9–11 tell the
  coordinator); results that were already lost before this lands (the forze watchers
  of 20:08 and 20:27, which the owner hands on by hand); a sensencajo reload that
  keeps its sessions, which DSH does not offer.
- **Related:** 0031 rows 9–11 and 18–22 (the stopped-subagent notice), 0027 row 18
  (messages to a previous coordinator), 0002 rows 1–2 (hub and spoke, one wake per
  turn), 0026 (pause), 0024 p1#4 (subagents that outlive a reload are equipped again).

---

## 1. Summary

At start, sensencajo looks at the last turn of each open thread and each current
coordinator. A turn a reload cut off is resumed with one message. Subagents still
running at start, started from a coordinator (current or previous) or an open thread,
are remembered. When one of them finishes, sensencajo passes its closing message to
the session that would have received it: the project's current coordinator, or the
thread.

## 2. Motivation

On forze at 19:55:15 sensencajo reloaded while DSH kept running (DSH's process had been
up since 02:53).

- Threads forze-10 and forze-11 were mid-turn. Both turns ended `aborted: disposed`
  at 19:55:15. Neither has `lastReportedTurn`, and neither ran again.
- The coordinator was idle. Forty-nine seconds later a rollover handed its work to a
  fresh one, whose first reply was that it was waiting on "forze-10 rework, #1190/#1191
  watchers, forze-11".
- The two watchers were background subagents of the old coordinator, started at 19:33
  and 19:52. They finished at 20:08:57 and 20:27:40 with their answers (CI green, open
  review threads). The old coordinator's log has no event after 19:56:32: DSH never
  delivered either result.

The project then stalled until the owner noticed.

## 3. Current state

- **Turn ends.** `index.js` listens to `session/event`. A thread's `turn/end` calls
  `wake`, which reports to the coordinator. A turn ended by the plugin's own disposal is
  not reported: sensencajo is going down with it. At start, `resendReports` re-sends
  only a `pendingReport` that a crash interrupted mid-send (0015 row 12).
- **Settlements.** DSH's subagent manager (`dsh-subagent/src/manager.ts`,
  `notifySettlement`) delivers a finished background child's result with
  `ctx.agents.get(parentId)`. It returns without a word when the parent's fiber is not
  active or the parent is not the activation's root, which is the case once sensencajo
  has disposed and re-created the parent. A delivered result appears in the parent's log
  as a `user/message` whose `source` is `{ kind: 'subagent-settled', senderSessionId:
  <child id> }`.
- **0031's notice** covers subagents a DSH reload *stopped* (`turn/end` with
  `aborted` / `parent`). It finds them through usage cursors' `startedAt`. None of the
  124 cursors in the owner's store has one, so the fix here does not depend on it.
- **At start,** `index.js` already walks `ctx.agents.list()` to equip subagents that
  outlived a reload (0024 p1#4).

## 4. Goals / Non-goals

**Goals**

- No session sensencajo owns is left idle by a reload it did not ask for.
- No subagent result is lost because sensencajo reloaded.

**Non-goals**

- Replaying lost tool calls. The resumed session reads its own transcript and decides.
- Reporting the cut-off turn to the coordinator. The thread's next turn end reports as
  usual, so the coordinator hears once (0002 row 2).

## 5. Design

### 5.1 Resume a cut-off turn

Once at start, when the session controller is available, sensencajo reads the last
`turn/end` of:

- each thread that is not removed, archived or resolved, of a project that is neither
  paused nor archived;
- each project's current coordinator, when the project is not paused or archived and
  the coordinator is not archived in DSH.

When that `turn/end` has `reason.kind === 'aborted'` and `reason.reason.kind ===
'disposed'`, when (for a thread) its turn is past `lastReportedTurn`, and when the record
has not already resumed that turn, sensencajo sends the session:

```
<sensencajo-notice project="<name>">
A reload stopped your turn before it finished. Pick up where you left off.
</sensencajo-notice>
```

with kind `sensencajo-notice`. It then saves the turn as `thread.resumedTurn` or
`project.coordinatorResumedTurn`. A read or send that fails is logged as `sensencajo:
<id> not resumed after a reload: <error>`, and the turn is tried again at the next start.

### 5.2 Pass on what an orphaned subagent finished

At start, each live agent from `ctx.agents.list()` whose session header has `origin ===
'subagent'` and whose `parentSession` is one of these becomes an orphan, kept in memory:

- a project's current or previous coordinator;
- an open thread.

The reload re-created its parent, so DSH will drop its result.

A minute check looks at every orphan whose agent is gone or no longer `running`, and reads
from its own log the last turn's end and the newest text in that turn. A turn ended
`aborted` / `parent` is left to 0031's notice, and the orphan is dropped. Otherwise
sensencajo scans the parent's log back to the orphan's `subagent/catalog` entry:

- A `subagent-settled` message from the orphan means DSH delivered it after all. The
  orphan is dropped.
- Otherwise the result goes, kind `sensencajo-notice`, to the project's current
  coordinator when the parent was a coordinator, or to the thread:

```
<sensencajo-notice project="<name>">
<Subject> <name> <ended> after a sensencajo reload, so DSH could not hand over its result. Its closing message:
<text>
</sensencajo-notice>
```

- **`<Subject>`** is `Your subagent`, or `The previous coordinator's subagent` when its
  parent was a previous coordinator.
- **`<name>`** is the catalog entry's `name (label)`, its `name`, or the session id
  (0031 row 22).
- **`<ended>`** is `finished`, or `ended (<reason kind>)` for any other reason.
- With no text, the closing line reads `It left no closing message.`

The orphan is dropped once the message is handed over. A failed read or send is logged as
`sensencajo: result of subagent <id> not passed on, tried again at the next check: <error>`,
and the orphan is kept. An orphan whose project is archived, removed or without a
coordinator is dropped without a message.

## 6. Tests

`test/coordinator.test.js` and `test/threads.test.js` cover the following:

- A thread and a coordinator whose logs end `aborted` / `disposed` are resumed once.
- A completed turn, a reported turn, a paused project and an already-resumed turn are
  left alone.
- An orphan of the current coordinator, of a previous one and of a thread is passed on
  after it ends.
- One that DSH delivered is not passed on.
- A stopped one (`aborted` / `parent`) is left to 0031.
- A failed send is retried at the next check.

## 7. Out of scope

- **A notice to the coordinator about a resumed thread.** Its next report says what it
  did.
- **Persisting orphans across a second reload.** A subagent still running at the second
  start is found again then. One that ends between the two reloads is lost, which is
  accepted.

## 8. Risks

- **A disposal that is not a reload.** Removing a thread disposes it too, but removed
  and archived threads are skipped. A full DSH shutdown also ends turns `disposed`, and
  those turns are resumed too: the owner pauses a project to stop its work.
- **A double notice when DSH did deliver.** The parent-log check prevents it.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Resume and pass on.** All of §5, rows 1–6.
