# Spec 0033 — Rollover for a busy coordinator

- **Status:** ✅ Implemented — phase 1 built 2026-12-20: a coordinator past Roll over at is rolled over after 10 minutes without a turn end, even while its subagents run; what they send reaches the successor, and a DSH reload that stops one is told to it. Seen live on forze: 3 successors got results from the old coordinator's subagents.
- **Scope:** The automatic rollover (0027 row 5) waits for 30 minutes without a
  coordinator turn end and for none of the coordinator's subagents to be running.
  A coordinator in steady use never meets both conditions. This spec shortens the
  wait to 10 minutes and stops waiting for subagents.

  It touches `index.js` (the idle constant and the minute check's condition) and
  `client.js` (the Settings hint), with tests. No route, field or stored value is
  added. The threshold itself (`rolloverTokens`, default 150000) does not change.

  Not covered:
  - A hard ceiling that rolls over however busy the coordinator is. The owner chose
    against it on 2026-12-20, because it can switch sessions mid-conversation.
  - The successor's brief, which still says the old session "was archived" while
    its subagents finish (see §8).
- **Related:**
  - 0027 rows 2 and 5 (the hint and the automatic start, which this spec partly
    replaces).
  - 0027 rows 8, 12, 13, 18 and 20 (held messages, follow-ups to a previous
    coordinator, the archive owed, the unpin).
  - 0032 (results of subagents that outlive a reload).

---

## 1. Summary

A coordinator due a rollover is rolled over after 10 minutes without a turn end,
even while its subagents run. Their results still reach the successor through the
paths 0027 already has.

## 2. Motivation

On forze on 2026-12-20, the coordinator passed 150K tokens of context at 18:35. It
was rolled over by hand at 19:56, by which time it held 282K. In between, the gaps
between its turns were 0 to 7 minutes, with one of 12. Watcher subagents were often
running. The automatic start never qualified. Every turn after 18:35 read the whole
growing context again, which is spend 0027 meant to cap.

## 3. Current state

- **The wait.** `index.js::ROLLOVER_IDLE_MS` is `30 * 60000`. `runRollovers`
  skips a project while `Date.now() - (turnEnded.get(hub) ?? bootAt) <
  ROLLOVER_IDLE_MS`, while its agent is running, or while `runningChildren(hub) > 0`.
- **The hint.** The Settings hint (`client.js`, `rolloverHint`) says "and it has
  been idle 30 minutes".
- **Subagents across a switch:**
  - During the handoff, the pre-step gate holds every message bound for the old
    coordinator except the rollover request (0027 row 8), then delivers it to the
    successor (row 12).
  - DSH refuses to archive the old coordinator while its subagents run, so it is
    kept in `archiveOwed` (row 13) and unpinned (row 20).
  - Meanwhile anything that reaches it, a subagent's result included, is followed up
    to the successor (row 18).

## 4. Goals / Non-goals

**Goals**

- A coordinator in steady use is rolled over within minutes of a quiet spell once
  it passes the threshold.

**Non-goals**

- Switching in the middle of a conversation with the owner. The 10-minute wait
  stays for that reason.

## 5. Design

### 5.1 The automatic start

`ROLLOVER_IDLE_MS` becomes `10 * 60000`. The `runningChildren(hub) > 0` condition
is removed from the automatic start. All other conditions of 0027 row 5 stand:

- `rolloverTokens > 0` and `coordinatorContext >= rolloverTokens`;
- the project is not paused or archived, and not already rolling over;
- the coordinator's agent is not running now;
- the wait counts from start-up after a restart.

### 5.2 The hint

`rolloverHint` reads: `Start a fresh coordinator session once its context passes
this many tokens and it has been idle 10 minutes. 0 for never.`

## 6. Tests

The rollover test in `test/coordinator.test.js`:

- An automatic start does not happen at 9 minutes.
- It does happen at 10 minutes with a subagent running.
- A subagent's result that reaches the old coordinator after the switch is followed
  up to the successor. This already holds under 0027 row 18; it is re-checked with a
  running child.

## 7. Out of scope

- **A hard ceiling (option 2 of 2026-12-20).** Add it if a coordinator is seen
  growing past the threshold for long despite the shorter wait.
- **Naming the still-running subagents in the successor's brief.** The handoff
  request already asks the old coordinator what it is waiting on and from whom.

## 8. Risks

- **The successor's brief says the old session "was archived"** while DSH still
  refuses because its subagents run. The owner can still read it either way, and the
  archive follows within a minute of them finishing. Accepted.
- **A rollover while the owner pauses for more than 10 minutes mid-conversation.**
  The successor's brief and the handoff carry what was decided. Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Shorter wait, subagents allowed.** §5, rows 1–3.
