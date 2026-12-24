# Spec 0034 — A thread cannot weaken its own check

- **Status:** ✅ Implemented — phase 1 built 2026-12-21: each project folder takes Check files beside its check; a done thread that edited, created or moved one is sent back before the check runs, unless its scope names it; the fresh review asks for each change that weakens a test or check. Seen live on forze: 2 done reports sent back for edited check files.
- **Scope:** The done gate (0016) runs the owner's check command in the thread's
  own worktree. That means a thread can change what the command does: edit the test
  script it calls, the test configuration, a baseline, or the tests themselves.
  Today only a line in the coordinator's rules guards against this.

  This spec adds two guards:
  - **Check files.** The owner lists, per project folder, the files the check
    depends on. A done thread that changed one is sent back before the check runs.
  - **A reviewer question.** The fresh review brief asks for every change that
    weakens a test or check.

  It touches:
  - `index.js`: the project edit route, the done gate, the coordinator's rules line.
  - `store.js`: the review brief and how a review's lines are counted.
  - `client.js`: a Check files field in project Settings.
  - tests.

  Not covered:
  - Running the check against the base commit's copies of its files.
  - A default list of check files.
  - Check output that prints the worktree path in the opened row (0028 row 13's
    edge case).
- **Related:**
  - 0016 rows 1 and 4 (only the owner's command runs, through DSH's shell).
  - 0022 rows 18–19 (files changed outside the contract's scope).
  - 0030 row 13 and 0031 rows 5–6 (the review brief and its record).
  - 0028 (project Settings).

---

## 1. Summary

The owner names the files their check depends on. A done thread whose change
touches one is sent back, unless its contract's scope names the file. The fresh
reviewer is also asked to name any change that weakens a test or check.

## 2. Motivation

The done gate exists because a model's "done" is not evidence. A model held to a
failing check has a cheap way out: make the check easier. It can skip a test,
loosen an assertion, change the `test` script, or raise a baseline. The command
still exits 0, so the gate passes and the report says done.

The audit of 2026-12-21 found this gap under 0016 row 1. That row keeps the
*command* the owner's, but the files it runs are in the thread's worktree.

## 3. Current state

- **The command.** The done gate (`index.js:2209`, the `agent/turn-stopping`
  listener) runs `project.checks[thread.dir]`. It runs in `thread.worktree`,
  through DSH's shell, when a thread's report says done. A failure is steered back
  into the same turn, up to `checkRetries` times. Only the owner sets the command
  (0016 row 1, LOCKED).
- **The scope check.** When a thread with a contract reports done, `outsideScope`
  (`index.js:2377`) lists the files it changed since its base commit, plus
  untracked files, that no scope glob matches (0022 rows 18–19). The report carries
  them, and the coordinator judges them. A thread with no contract, or a scope that
  names the file, is not flagged.
- **The rules line.** `index.js:113` tells the coordinator that the check command
  and its configuration and baseline files are the owner's, never to list them in a
  scope, and to send back any change to them. Nothing enforces this.
- **The review brief.** `store.js::reviewBrief` asks for one line per criterion and
  one per departure (`contradicts | omits | adds | settles`). `DEPARTURE_LINE`
  (`store.js:540`) counts those lines. Nothing asks about weakened tests.

## 4. Goals / Non-goals

**Goals**

- A change to a file the owner names as the check's is caught before the check
  runs, with or without a contract.
- A weakened test the owner did not name, such as a skipped test, is caught by the
  fresh review.

**Non-goals**

- Guessing which files a check depends on. Only the owner knows.
- Blocking legitimate changes the owner asked for. Those go through the scope.

## 5. Design

### 5.1 Check files

Per project folder, the owner sets a list of globs beside its check command:

- **Where:** project Settings, Checks group, a second input under each folder's
  check.
  - label: `Check files`
  - placeholder: `vitest.config.*, test/baseline/**`
  - hint: `Files the check depends on, as globs separated by commas. A thread that
    changes one is sent back before its check runs, unless its scope names the
    file.`
- **Stored as:** `project.checkFiles[dir]`, an array of trimmed, non-empty globs.
- **Saved through:** the owner-only route `POST /sensencajo/project` as
  `changes.checkFiles`, an object of comma-separated strings by folder
  (`EDITABLE.checkFiles: 'object'`).
  - An empty string removes the folder's list.
  - A folder that isn't the project's is refused, as `checks` is.
  - A folder removed from the project drops its list, as `checks` does.
- **Who can set it:** no tool a model can call sets, changes or supplies a check
  file, as for the command (0016 row 1).

### 5.2 The gate

When a thread reports done and its folder has a check command and check files,
sensencajo first lists what the thread changed.

1. **What it lists:**
   - files changed since `thread.baseCommit`, plus untracked files, the same listing
     `outsideScope` uses;
   - matched against the folder's globs, with `outsideScope`'s dot rule.
2. **What is allowed:** a matching file that a glob in the thread's contract scope
   also matches. The coordinator lists one there only when the owner asked for that
   change (§5.4).
3. **When any other file matches:**
   - The check is not run.
   - The result counts as a failed run against `checkRetries`.
   - `thread.check` becomes `{ at, passed: false, edited: [files] }`.
   - While retries remain, the thread is steered back into the same turn, kind
     `sensencajo-check`:

     ```
     sensencajo did not run this project's check: the change edits files the check depends on.
     Files: {files, comma-separated}
     They are the owner's. Restore them with: git checkout {baseCommit} -- {files, space-separated}
     Then end your turn with Status: done again.
     If the task needs them changed, end your turn with Status: blocked and say why.
     ```
   - Once the retries are spent, the report carries the failed check like any
     other, with output `Check files edited: {files}`.
4. **When it can't list:** with no base commit, or when git fails, sensencajo
   logs `sensencajo: check files of {id} not listed, the check runs as before:
   {error}` and runs the check as today.

### 5.3 The review brief

Both briefs, the contract one and the task-only one, gain a line before the closing
"Finding nothing…" line:

```
Also one line for each change that weakens a test or check: a test deleted, skipped or loosened, or a test script, check configuration or baseline changed: 'weakens: what, path:line'.
```

`DEPARTURE_LINE` counts `weakens` lines as departures, so they show in the
Quality card's departures.

### 5.4 The rules line

`index.js:113` becomes:

```
- The project's check command, its configuration and baseline files, and the folder's check files are the owner's: list one in a thread's scope only when the owner asked for that change, and send back as rework any other change a thread makes to them.
```

## 6. Tests

- **The project edit route:**
  - stores `checkFiles` as trimmed arrays;
  - removes a list given an empty string;
  - refuses another folder's list;
  - drops a removed folder's list.
- **The done gate:**
  - an edited check file sends the thread back with the exact text, does not run
    the check, and records `edited`;
  - the same file named in the contract's scope runs the check;
  - a folder with no check files runs the check;
  - a listing failure logs the warning line and runs the check;
  - once retries are spent, the report carries `Check files edited: …`.
- **The review:**
  - both briefs carry the `weakens` line;
  - a recorded reply's `weakens` line counts as a departure.
- **Settings:** the Check files field saves through the route.

## 7. Out of scope

- **Running the check with the base commit's copies of the check files.** That
  needs a second checkout or edits to the thread's worktree. Sending the thread
  back is simpler and visible.
- **A default list** such as `package.json`. A dependency change would bounce every
  thread. The owner picks globs narrow enough for their repository.
- **0028 row 13's edge case:** a failed check's raw output can print the worktree
  path in the opened row.

## 8. Risks

- **A broad glob such as `package.json`** bounces every thread that adds a
  dependency. The hint says globs, and the owner can narrow them. Accepted.
- **Test files themselves.** Listing `test/**` would stop every thread that adds a
  test. So tests are left to the reviewer's `weakens` line, not the gate. Accepted.
- **A thread restores the file and then writes the same change by another route,**
  for example in a file the globs don't name. The reviewer line is the second net.
  Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Check files, the gate, the review line.** All of §5, rows 1–7.
