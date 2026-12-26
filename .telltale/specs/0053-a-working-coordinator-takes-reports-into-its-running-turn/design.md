# Spec 0053 — A working coordinator takes reports into its running turn

- **Status:** 🚧 In progress — phase 1 built 2026-12-26: a thread's report and a followed pull request's message join the coordinator's running turn at its next step; while it rolls over they queue as before. Next: a live check on forze after a DSH restart.
- **Scope:** how a thread's report and a followed pull request's message reach
  a coordinator that is working. It touches `index.js` and tests. No contract
  changes: the messages keep their text, source and id. Not covered: holding a
  message back to wait for others, the messages of a pause or a rollover,
  budget and memory messages.
- **Related:** 0015 rows 7 and 11 and 0002 row 4 (why reports queue today);
  0038 row 3 (the pull request message); 0027 row 8 (what a rollover holds).

---

## 1. Summary

A report or a pull request message that arrives while the coordinator works
joins the turn it is in, at its next step. It no longer waits for a turn of its
own.

## 2. Motivation

forze, 20 to 26 December 2026: the coordinator is 57% of $82, and 78 of its
turns began the moment the turn before ended, with a report (38) or a pull
request message (40) that had queued meanwhile. 36 of them were on 25 December
alone. Each turn ends with a request of its own that rereads the whole history,
about 120,000 tokens. Those last requests cost $0.98. 22 of the 78 turns were
that one request and nothing else.

The first estimate, $6.18, counted every turn that began within 5 minutes of
the last one, 471 by the count used here. Most of those cannot be joined: 210
began with a helper the coordinator had just started and had to wait for.

What it also changes: the coordinator hears of news while it works, not after.

## 3. Current state

- `deliverReport` and the pull request watch (`followupTo`) use
  `agent.followup()`. DSH puts that in its `next-turn` queue and takes one
  message from it per turn.
- `agent.steer()` uses the `next-step` queue. A running turn takes all of that
  queue before its next request, and goes on when it would have ended. An idle
  agent starts a turn with it. `sensencajo_message_thread` uses it already, and
  DSH hands a finished helper's result to the coordinator the same way.
- `gateRollover` holds what reaches a coordinator while it rolls over, step by
  step.

## 4. Goals / Non-goals

**Goals**

- A message that arrives during a turn costs no turn of its own.

**Non-goals**

- Holding messages back for some minutes to collect more. It delays every
  report, and in the logs most close turns wait on a helper, not on a report.
- Other messages. They are rare, and a pause's or a rollover's come in an order
  that matters.

## 5. Design

`deliverReport` and the pull request watch send with `agent.steer()`. While the
project's coordinator rolls over (`project.rollover` is set) they send with
`agent.followup()` as before: a message that joined the handoff turn would make
the old coordinator go on after its handoff, and the handoff is that turn's
last text.

A report found unsent after a restart goes the same way. The check that keeps
it from arriving twice looks for its id in the log, which both queues write.

## 6. Tests

- A report and a pull request message are steered; during a rollover both queue.
- A report keeps its id, and one sent again after a restart is steered too.

Not tested here: that DSH joins a steered message to a running turn. That is
DSH's behaviour, relied on since 0015.

## 7. Out of scope

- Fewer turns for a pull request's feedback. A spec of its own.

## 8. Risks

- **The coordinator turns to a report in the middle of an answer to the owner.**
  Accepted: it already happens with helpers' results.
- **A longer turn is lost as a whole when it is stopped.** Accepted: stopping
  also emptied the queue before.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Steer reports and pull request messages.** Rows 1 to 3.
