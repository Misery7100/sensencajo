# Spec 0041 — Nothing in flight is lost at a rollover or a reload

- **Status:** ✅ Implemented — phase 1 built 2026-12-22: a working turn is held only while the thread's own subagents or background jobs run, and otherwise reported; subagents a reload stopped are told to the coordinator, and a held thread whose work a reload killed is nudged once; the rollover brief lists the watched pull requests and the old coordinator's running subagents, and the Coordinator card counts the watches. Seen live on forze, except the two messages after a restart that stops a subagent or job, which only tests cover.
- **Scope:** After a rollover the owner sees threads that finished and sit idle,
  and a coordinator that thinks its watches and subagents died. Three causes,
  found in forze's logs, each fixed here:
  - **A thread that ends a turn saying working is never reported** when
    nothing runs that would wake it. It waits forever; its coordinator is
    never told.
  - **A subagent a DSH reload stopped is never told** to its coordinator,
    because DSH records the stop with a reason sensencajo does not look for.
  - **The successor's brief lists only threads**: not the pull requests
    sensencajo watches, not the old coordinator's subagents still running.

  It touches:
  - `index.js`: the hold rule at a thread's turn end, the thread's and the
    coordinator's rules, the stopped-subagent check, the rollover brief, the
    state route.
  - `client.js`: a caption on the Coordinator card.
  - tests.

  Contract changes:
  - A thread turn with status working is reported when nothing runs.
  - GET /sensencajo/state gains `prWaits` per project, a count.

  Not covered:
  - The successor's first reply in another language (a separate look).
  - Restarting what a reload stopped: the coordinator decides.
- **Related:**
  - 0015 row 10 (the hold), 0005 p2#10 (a round's hold).
  - 0031 rows 9-11 (the stopped-subagent check), 0033 rows 3-4.
  - 0027 rows 9-14 (the switch and its brief), 0038 (pull request waits).
  - 0028 (the panel).

---

## 1. Summary

A thread's turn that says working is held only while a subagent or a DSH
background job of the thread still runs, since only those start its next turn;
otherwise it is reported, and the coordinator's rules say what a working report
asks of it. The thread's rules say to use working only while such work runs.
The stopped-subagent check counts a stop DSH records as disposed. The
successor's brief lists the project's pull request waits and how many of the
old coordinator's subagents still run, and the Coordinator card shows how many
pull requests sensencajo watches.

## 2. Motivation

Read from forze's 9 coordinators, 8 rollovers and 28 threads, 2026-12-20 to 21:

- **Held working turns.** forze-10, started before the 19:56 rollover, ended
  turns 2 and 3 with `Status: working — push withheld for grant`. Nothing ran
  in it; it waited for the coordinator, which never heard. The new coordinator
  pinged it by hand at 21:35 and again at 23:07. forze-21's turn 2 was the
  same. These are the threads that "finish and stay stale".
- **Reload stops never told.** No coordinator ever got 0031's notice, though
  reloads stopped three subagents: `reviewer-forze-14-r12` at 05:51, and the
  watchers of PRs 1190 and 1191 at 19:55. Each stopped subagent's log ends with
  `turn/end` reason `{ kind: 'aborted', reason: { kind: 'disposed' } }`; the
  check looks only for `parent`. Two reloads came minutes before a rollover
  (05:51 then 05:55, 19:55 then 19:56), so the loss looked like the rollover's.
- **A thin brief.** At the 23:41 rollover all three pull requests had live
  sensencajo waits. The brief said nothing of them; the successor told the
  owner "watchers died with the archive", and the owner saw no jobs anywhere.
- **What works.** Every subagent of an old coordinator still running at a
  switch reached the successor (3 of 3), and no thread report went to an
  archived coordinator.

## 3. Current state

- **The hold** (`index.js:2544`, 0015 row 10): a turn whose report status is
  working, or unknown while `runningChildren(sessionId) > 0`, sends no report
  and keeps `lastReportedTurn`. A round's end uses the same test
  (`index.js:2521`).
- **`runningChildren`** (`index.js:2625`) reads
  `ctx.get('subagents')?.capacityOf(agent).running`; it does not see DSH
  background jobs, which also start the session's next turn when they settle
  (DSH `docs/subsystems/jobs.md`; `ctx.jobs.list(caller)` lists a session's
  jobs with `status` running, stopping, completed, killed or failed).
- **The thread's rules** (`index.js:213`): 'Use working when you stop
  mid-task, for example while subagents run.'
- **The coordinator's Reports rules** (`index.js:123`) list the statuses and
  say nothing of working.
- **The stopped-subagent check** (`index.js:2993`, 0031 row 10) names a
  subagent only when its last `turn/end` reason is aborted with inner kind
  `parent`.
- **The brief** (`rolloverState`, `index.js:1004`) lists the project's threads,
  queued starts and budget. Pull request waits live in `project.prWaits`
  (`{ [url]: { at } }`, `index.js:1914`); the panel never sees them.

## 4. Goals / Non-goals

**Goals**

- A thread that stops with nothing running reaches its coordinator.
- A subagent a reload stopped is told to its coordinator once.
- A successor knows what is still in flight.
- The owner sees in the panel that sensencajo is watching.

**Non-goals**

- **Restarting stopped subagents.** The notice says what stopped; the
  coordinator decides whether to start it again.
- **Naming the old coordinator's running subagents.** Their names need a log
  read; the count, and the handoff, are enough to expect their answers.
- **Thread rules for other statuses.** Unchanged.

## 5. Design

### 5.1 The hold

At a thread's turn end, with no step cap, a report whose status is working or
unknown is held only while the thread has work in flight: its running
subagents (`capacityOf(...).running`) plus its DSH background jobs whose status
is running or stopping (`ctx.get('jobs')?.list(sessionId)`). A host without the
service, or a call that throws, counts 0. Otherwise the turn reports as any
other, with status working. A round's end (0005 p2#10) uses the same test.

### 5.2 The rules

- **Thread:** 'Use working only while a subagent or background job you started
  still runs; it starts your next turn when it ends. When you wait for the
  coordinator or the owner, use question or blocked.'
- **Coordinator,** after the line listing the statuses: 'A working report means
  the thread ended its turn with nothing running that would wake it: answer what
  it waits for, or tell it to go on.'

### 5.3 The stopped-subagent check

A candidate's last `turn/end` with reason `{ kind: 'aborted' }` and inner kind
`parent` or `disposed` counts as stopped. Everything else of 0031 rows 9-11
stands.

### 5.4 The brief and the panel

- **The brief's Project state** gains, after the threads, one line per pull
  request wait of the project, oldest first:
  `- Watching {url} since {HH:MM} UTC; sensencajo tells you when it settles`,
  and, when the old coordinator has running subagents at the switch:
  `- {n} of the previous coordinator's subagents still run; their answers come to you`
  (`1 of the previous coordinator's subagents still runs; its answer comes to you`
  for one).
- **The state route** gives each project `prWaits`, the number of its waits.
- **The Coordinator card** shows `Watching {n} pull requests` (`Watching 1 pull
  request`) as a caption while any wait.

## 6. Tests

1. A working turn with nothing running is reported, with status working; with a
   running subagent or a running background job it is held; unknown is held the
   same way and reported when nothing runs.
2. The thread's and the coordinator's rules carry §5.2's lines.
3. A subagent whose log ends aborted with inner kind disposed is told once.
4. The brief carries the wait lines and the running count; the state carries
   `prWaits`; the card shows its caption.

## 7. Out of scope

- **The successor's reply language.** Looked at separately.
- **A wake timer** for a held thread. Once nothing runs, it is reported at once.

## 8. Risks

- **DSH counts a job as running after it ends**, so a thread stays held. Its
  settlement starts the next turn, which reports. Accepted.
- **A thread says working while waiting on something outside DSH** (a pull
  request's CI). It is reported; the coordinator watches the pull request
  itself (0038). Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Report, tell, brief.** All of §5, rows 1-6.
