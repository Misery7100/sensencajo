# Spec 0016 — Done gate

- **Status:** ✅ Implemented — phase 1 built 2026-12-16 and checked live by the owner: each project folder can carry one check command, set in project Settings; when a thread reports done, sensencajo runs it in the thread's worktree, sends a failure back into the same turn at most twice, and reports check="passed", "failed" or "not-run" to the coordinator; the panel shows a chip.
- **Scope:** A thread is done only when a check command the owner set for its
  repository exits 0 in the thread's worktree. When a thread ends a turn with
  `Status: done` (0015's report block), sensencajo runs that command itself through
  DSH's shell service, under the thread's own sandbox. On failure it sends the output
  back into the same turn, at most twice, so the thread fixes it without a new turn;
  the report then tells the coordinator whether the check passed. Touches `index.js`
  (a new `agent/turn-stopping` listener, the report path, project editing),
  `store.js` (the envelope), `client.js` (a Checks group in the project Settings
  modal and a check chip on thread rows). Contract changes: projects gain `checks`;
  the project edit route accepts it; the envelope gains a `check` attribute; Config
  gains two fields. Not covered: checks chosen per spawn by the coordinator, fast test
  samples for long suites, CI, and review (0015's reviewer is an instruction).
- **Related:** 0015 (the report block and `status`; this spec waits on its P1), 0002
  rows 2–3 (reports), 0003 (project editing), 0004 (thread lifecycle), [the research
  report](../../../reports/Sensencajo%20orchestration%20and%20cost.md) §"Specs, tests
  and a fresh reviewer replace reading diffs", roadmap rank 5.

---

## 1. Summary

The owner gives each repository of a project a check command, such as `npm test`.
When a thread says it is done, sensencajo runs that command in the thread's worktree,
in the same sandbox as the thread's own shell, before the turn closes. A failure goes
back to the thread as a message in the same turn, with the exit code and the last
2000 characters of output, at most twice per turn. The coordinator's report says
`check="passed"`, `"failed"` or `"not-run"`, and a failed check carries its output.
Thread rows in the panel show the last result.

## 2. Motivation

The owner does not review code; a thread's own "tests pass" is self-report.
Carlini's C compiler run worked only because "the verifier must be nearly perfect";
Claude 4's and Agentless's parallel runs discard patches that break visible tests;
MAST's verification step gave the largest measured fix, +15.6% (research report,
§"Specs, tests and a fresh reviewer"). Today sensencajo reports whatever the thread
wrote: `wake` sends the last assistant text, and nothing runs the tests.

Each failed check found by the coordinator costs a coordinator turn on the expensive
model and a new thread turn. Sending the failure straight back into the thread's
still-open turn costs one step on the thread's own model, with its cache warm.

## 3. Current state

- No project field names a test or check command. `index.js::EDITABLE` lists the
  fields the Settings modal may change: memory, preset, dirs, models, efforts,
  coordinatorPreset.
- Thread records hold `dir` (the source repository) and `worktree` (its checkout).
- `index.js` keeps the turn's last assistant text per thread in `lastText` and reports
  at `turn/end` (`wake`). 0015 P1 adds `store.js::reportStatus(text)`.
- `index.js` imports `execFile` only for a read-only `git status` when archiving.

DSH facts (under `~/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/`):

- `ctx.shell` is the service DSH's own bash tool runs on: `resolve({ command,
  workdir, timeoutMs, signal, env, sandboxPolicy, ... })`, then `execute()`, then
  `result()` giving `exitCode`, `signal`, `timedOut`, `aborted`, `stdout`, `stderr`
  (`dsh-shell/src/types.ts:72-176`, `src/index.ts:95-104`). A nonzero exit is a
  result, not a rejection.
- Without `sandboxPolicy` a request falls back to the deployment policy, rooted at
  DSH's own working directory, not the worktree (`dsh-bash-sandbox/src/index.ts:85-87`,
  `dsh-sandbox-policy/src/index.ts:224-250`). The bash tool passes
  `sandboxPolicy.resolve({ session: agent.session })`, which roots it at the session's
  working directory, the worktree for a thread (`dsh-tool-bash/src/index.ts:284-287`).
- The bash tool caps a call at 600000 ms (`dsh-bash-local/src/index.ts:102-103`).
- `agent/turn-stopping { agent, turn, signal }` is awaited when a turn is about to
  close with nothing pending; a listener that calls `agent.steer(...)` makes the
  turn run another step, and none closes it. It fires only after a step that ended
  normally (completed or max tokens), not on errors, aborts or blocked turns, and
  before `turn/end` (`dsh-agent/src/runtime-types.ts:401-418`,
  `dsh-agent-loop/src/agent.ts:378-382, 410`).
- Plain `node:child_process` runs with the host's full permissions and no sandbox.

## 4. Goals / Non-goals

**Goals**

- "Done" means the owner's check passed in the thread's worktree, run by sensencajo.
- A failure is fixed in the thread's open turn, on its model, without a coordinator
  turn, a bounded number of times.
- The coordinator and the panel see the result.
- The check runs with no more power than the thread's own shell.

**Non-goals**

- Checks chosen by a model, per spawn: a model-written command would run without the
  approval flow the thread's own shell has. The owner sets every command.
- Running the check on turns that do not claim done: a test suite per turn costs time
  and tells the coordinator nothing it asked for.
- A fast sample of a long suite: the owner can set a faster command.

## 5. Design

### 5.1 Check commands per repository

A project gains `checks: { [dir]: string }`, keyed by entries of `project.dirs`, absent
by default. The project edit route accepts `changes.checks` as an object of strings
(`EDITABLE.checks: 'object'`, refused otherwise with `checks must be an object of
commands`). `editProject` merges it into `project.checks`: an empty or blank string
deletes that key; a key that is not one of the project's folders after the edit is
refused with `<dir> is not a dir of project <id>`. A folder removed by the same or a
later edit loses its check. No model tool can set or read-and-run a check other than
the owner's stored one.

The project Settings modal gains a group **Checks**, one row per folder: the folder
path as title, a text input with the command, and the hint "Runs in a thread's
worktree when the thread reports done. It must exit 0." Saving sends only changed keys.

### 5.2 When the gate runs

sensencajo listens to `agent/turn-stopping`. It runs the gate when all hold:

- the agent is a recorded thread that is not removed;
- `reportStatus(lastText.get(agent.id))` is `done`;
- `project.checks[thread.dir]` is a non-blank string;
- this turn has used fewer than `cfg.checkRetries` steers (below).

Otherwise it does nothing and the turn closes as today.

### 5.3 How it runs

```js
const shell = ctx.get('shell')
const run = await shell.execute(shell.resolve({
  command, workdir: thread.worktree, timeoutMs: cfg.checkTimeoutMs, signal,
  sandboxPolicy: ctx.get('sandboxPolicy')?.resolve({ session: agent.session }),
}))
const result = await run.result()
```

Config gains `checkTimeoutMs` (default 600000) and `checkRetries` (default 2). Never
`node:child_process`. Without the `shell` service the gate records `not-run` with the
reason `no shell service`. The thread shows as working while the check runs; the turn's
`signal` kills the check when the owner stops the thread, and an aborted run records
nothing and steers nothing.

Passed: `exitCode === 0` and not timed out. Anything else failed.

### 5.4 A failed check

While this turn has used fewer than `checkRetries` steers, sensencajo steers the thread
with a user message, source `{ kind: 'sensencajo-check' }`, text:

```
sensencajo ran this project's check, and it failed, so the task is not done yet.
Command: {command}
In: {worktree}
{[exit code: N] | [timed out after N ms] | [killed by SIGNAL]}
{last 2000 characters of stdout, then [stderr] and stderr}
Fix the cause, then end your turn with Status: done again.
```

The turn runs another step. When the steers are used up, the turn closes with the
check failed. The count is per thread turn: a new turn, such as one the coordinator's
rework message starts, has `checkRetries` again.

### 5.5 What the coordinator and panel see

The turn's last gate result, kept in memory per thread turn, goes into the report:
`reportText` puts `check="passed" | "failed" | "not-run"` after `status`, and no
attribute when no gate ran. A failed or not-run check appends, after the summary:

```
Check failed: {command}
{exit line}
{last 2000 characters of output}
```

(`Check not run: {reason}` for not-run.) The thread record keeps the last result,
`check: { at, passed, exitCode }`, and the panel's thread row shows a chip "Check
passed" or "Check failed" from it. 0015 §5.1's protocol adds one sentence under
Reports: "A done report counts only with check="passed" or no check attribute; a
failed check goes back to the thread like rework."

## 6. Tests

Host, with fake `shell`, `sandboxPolicy` and agents with `steer`:

- `checks` edits: set, change, blank deletes, a foreign key refused, a non-object
  refused, a removed folder drops its check.
- turn-stopping with `Status: done` and a check runs it with the worktree, timeout,
  signal and the session's sandbox policy; no run for other statuses, removed threads,
  folders without a check, or non-thread agents.
- a failing check steers the thread with the exact text, twice at most per turn; a
  passing one steers nothing; the report carries `check="passed"`, or `"failed"` with
  the output tail; no `shell` gives `not-run`.
- the thread record and panel state carry the last result; the client shows the chip
  and the Checks group, and saves only changed keys.

Live: set `npm test` (or a command that fails once) on a project folder; a thread
that says done with a failing check gets the failure in the same turn and fixes it;
the coordinator's report shows `check="passed"`; a check that writes files in the
worktree is not refused by the sandbox.

## 7. Out of scope

- Per-spawn or coordinator-chosen checks: see Non-goals; a list of owner-named checks
  the coordinator picks from can follow if one command per repository proves too
  coarse.
- Gating spawns, merges or the owner's actions on a check.
- Running the check on threads created before checks were set: it applies to any
  thread's next done turn.

## 8. Risks

- **Long suites hold the turn open** up to `checkTimeoutMs`, and twice more on
  failure. Accepted: the owner picks the command and the timeout.
- **A flaky check** costs up to two forced steps. Bounded by `checkRetries`.
- **A thread that never writes `Status: done`** is never checked. The coordinator
  protocol (0015) asks for it on every turn; the report shows `status="unknown"`.
- **The sandbox refuses something the check needs** (network for package installs).
  The output shows the refusal; the owner adjusts the command.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The gate.** §5, all rows. Waits on 0015 P1 (`reportStatus`). Live check as in §6.
