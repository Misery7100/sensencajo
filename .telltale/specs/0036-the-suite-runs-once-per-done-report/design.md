# Spec 0036 — The suite runs once per done report

- **Status:** ✅ Implemented — phase 1 built 2026-12-21: when a folder has a check command, threads leave it to sensencajo's run at done, the coordinator names it as the suite criterion's check, the gate records the clean commit it tested, and the review brief tells the reviewer it passed on that commit; every thread and reviewer runs targeted tests first and the whole suite at most once. Seen live on forze: 37 of the 38 threads started since never ran the whole suite themselves, and reviewers went from 40 runs a day to 1 or 2. Phase 2 built 2026-12-24, after one thread ran it 15 times in a day because rework asked for it: the coordinator's rules now say never to ask a thread for it.
- **Scope:** Each done report should run the project's whole test suite once.
  Today the thread runs it, often several times, and then the fresh reviewer runs
  it again.

  When a folder has a check command:
  - the done gate's run (0016) is the one run;
  - the thread does not run the check itself;
  - the reviewer is told the run passed, on the same commit, and does not repeat it.

  Every thread and reviewer is also told to run targeted tests first and the whole
  suite at most once.

  It touches:
  - `index.js`: the thread protocol, the coordinator's rules, the done gate's
    record, the review brief tool.
  - `store.js`: the review brief text.
  - `README.md`: the check section.
  - tests.

  Contract change: `thread.check` gains `head`.

  Not covered:
  - Making any project's suite faster. For forze that is the owner's check
    command (§5.5).
  - Running the check in parallel shards.
- **Related:**
  - 0016 (the done gate) rows 1 and 4 (only the owner's command runs, through
    DSH's shell, with `checkTimeoutMs`).
  - 0034 (check files).
  - 0022 row 6 and 0031 row 3 (the review brief).
  - 0030 row 13 (a review without a contract).

---

## 1. Summary

The project's check command becomes the single full run of the suite for a done
report:

- sensencajo runs it when the thread reports done, as it does today.
- The thread is told not to run it.
- The reviewer is told that it passed on the commit under review.
- The coordinator names it as the suite criterion's check.

Every thread and reviewer, with a check or without, is told to run targeted tests
first and the whole suite at most once.

## 2. Motivation

From the forze session logs of 2026-12-20 and 2026-12-21:

- **The suite is slow.** forze's full unit suite is 31,180 tests and takes 650 s
  on one process (a reviewer's own run: "31180 passed, 113 skipped in 650.54s").
- **Threads ran it 38 times** (3.0 hours). 17 runs hit the 10-minute shell cap
  and went on as background jobs, which the thread then waited on.
- **Reviewers ran it 31 more times** (0.5 hours in the foreground, plus 3.3 hours
  of background-job waits). Each was a second full run of a commit the thread had
  just run.
- **Tests were 4.3 of the 10.8 hours** that threads spent in tools.

The duplication has three sources in sensencajo's own text:

1. **The coordinator's checklists** put "the test suite" in every task's
   criteria (`index.js:162`).
2. **The thread protocol** says "Report done only when every criterion's check
   passed" (`index.js` `threadProtocol`), so the thread runs the suite.
3. **The review brief** says "Treat each criterion as failing until evidence
   shows otherwise; run its check when your tools allow it"
   (`store.js::reviewBrief`), so the reviewer runs it again.

## 3. Current state

- **The done gate** (`index.js:2209`, 0016) runs `project.checks[thread.dir]` in
  the thread's worktree through DSH's shell, with
  `timeoutMs: cfg.checkTimeoutMs` (default 600000, `index.js:22`). It records
  `thread.check = { at, passed, exitCode, edited? }` (`index.js:2235`), with no
  commit. A done report then carries `check="passed"` or `check="failed"`.
- **The thread protocol** (`index.js:181`) says nothing about which tests to run
  or how often.
- **The review brief** (`store.js:513`) has no line about a check run by
  sensencajo. The tool that writes it (`index.js:1577`, `reviewBriefTool`) passes
  only the thread.
- **forze has no check command** (`project.checks` is unset).

## 4. Goals / Non-goals

**Goals**

- One full run per done report when a check is set, made by sensencajo.
- At most one full run per thread and per reviewer when none is set.

**Non-goals**

- **Trusting a thread's own claim of a passing suite.** The brief keeps the
  thread's reports out (0022 row 6). Only sensencajo's own run is cited.

## 5. Design

### 5.1 The gate records its commit

After the check has run:
- if the worktree is clean (`git status --porcelain` prints nothing), the gate
  records `thread.check.head = git rev-parse HEAD`;
- a dirty worktree, or either command failing, records no `head`.

### 5.2 The thread protocol

**A line for every thread**, after the line about never editing a test:

> `- While you work, run only the tests for what you changed. Run the whole test
> suite at most once, after your last change.`

**A line only when the thread's folder has a check command:**

> `- sensencajo runs this project's check when you report done and sends a
> failure back to you: do not run it yourself. Under Verified, write 'the project
> check' for a criterion whose check it is.`

`threadProtocol` reads `project.checks?.[thread.dir]` to decide.

### 5.3 The coordinator's rules

**A line under "A thread's task"**, only when some folder has a check:

> `- These folders have a check command, which sensencajo runs when a thread
> reports done: {dirs}. For a thread in one, write the test suite's criterion
> with the check 'the project check'; the thread and the reviewer do not run it
> again.`

**The checklist line** "Criteria go beyond the build: the test suite and one
runtime smoke check" stays as it is.

### 5.4 The review brief

`reviewBrief(thread, ran)` takes a second argument, `ran`. It is
`{ command, head }` when all of these hold:
- `thread.check.passed` is true;
- `thread.check.head` is set;
- the worktree's HEAD is still that commit;
- the worktree is clean when the brief is written.

Otherwise `ran` is undefined. The brief tool works out `ran`.

**With `ran`**, the brief adds this line after the line that says how to read
the change:

> `sensencajo ran the project's check on this commit ({head7}) after the thread's
> last turn, and it passed: {command}. Do not run it again; a criterion whose
> check is the project check is held by that run.`

**In every brief**, the line "Treat each criterion as failing until evidence shows
otherwise; run its check when your tools allow it." gains:

> ` Run the tests nearest the change first, and the whole suite at most once.`

### 5.5 The owner's step for forze

This is not code. The owner sets forze's check command to a suite run that
finishes inside `checkTimeoutMs` (600 s). For example, the unit suite through
pytest-xdist, which is installed (`-n auto`, 16 cores), with the markers
`just test` excludes and the environment in forze's `local-test-env` memory.
Measure it once before relying on it.

### 5.6 README

The check section gains one sentence:

> `The check is the one full run of the suite for a done report: threads and the
> fresh reviewer rely on it instead of running the suite themselves, so keep it
> fast enough to finish within checkTimeoutMs.`

## 6. Tests

**`test/coordinator.test.js`:**

1. **Head recorded.** A passing check on a clean worktree records
   `thread.check.head` as HEAD. On a dirty worktree it records no `head`.
2. **The thread protocol.**
   - A thread whose folder has a check gets both lines.
   - A thread whose folder has no check gets only the first.
3. **The coordinator's rules.**
   - With a check on one folder, they name that folder.
   - With no check, they leave the line out.
4. **The brief tool.**
   - After a passing check on an unchanged commit, the brief carries the ran line
     with the command and the short head.
   - After a new commit, a failed check, or no check, it does not.

**`test/store.test.js`:** `reviewBrief` with and without `ran`; the targeted-tests
sentence in both.

## 7. Out of scope

- **A faster suite for forze.** §5.5 is the owner's step: test commands are
  repository-specific.
- **Citing the thread's own suite run to the reviewer.** The brief carries none
  of the thread's text (0022 row 6).
- **Raising `checkTimeoutMs`** from Settings. It is plugin configuration today. A
  suite that needs more than 10 minutes should be made faster first.

## 8. Risks

- **The reviewer distrusts the line and runs the suite anyway.** It costs what it
  costs today. Accepted.
- **A check that tests less than the suite** (a subset) is cited as "the project
  check". The owner chose the command, and the criterion names it. Accepted.
- **A thread skips the suite and reports done.** With a check set, the gate
  catches failures, as today. Without one, the reviewer runs the suite once.
  Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — One run of the suite.** All of §5 except 5.5, rows 1–6.
- **P2 — Rework too.** Row 4 as amended on 2026-12-24. Waits on P1.
