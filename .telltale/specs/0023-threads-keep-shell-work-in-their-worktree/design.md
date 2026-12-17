# Spec 0023 — Threads keep shell work in their worktree

- **Status:** ✅ Implemented — phase 1 built 2026-12-17 and checked live by the owner: threads and their subagents are denied tersio's rtk_run, which runs every command in the home folder, and are told to run shell commands with bash; the README says how to keep bash working under tersio's RTK mode.
- **Scope:** Keeps a thread's shell commands inside its git worktree when another DSH
  plugin offers a shell tool that runs elsewhere. Thread sessions and their subagents
  lose tersio's `rtk_run`, which always runs in the home folder, and the thread
  protocol tells them to run commands with `bash`. The README tells the owner that
  tersio's RTK mode breaks `bash` unless the `rtk` binary is installed. Touches
  `index.js`, `README.md` and their tests. Contract change: one more denied tool on
  thread sessions and their subagents, and one protocol line. No new event types
  (0001 row 2), no new wakes (0002 row 2), no shell call of sensencajo's own.
- **Related:** 0002 row 1 (LOCKED: threads are denied `session_send_message`; this
  spec widens the same deny), 0022 rows 18–19 (the scope check, which reads only the
  worktree), 0016 (the done gate, which runs the owner's check through DSH's shell in
  the worktree and is unaffected). The owner's live checks of 0022 P4 in
  `.telltale/specs/0022-thread-contract-as-data/phases/p0.yaml` (notes p0#4, p0#5).
  tersio 2.25.30, `~/.dsh/profiles/web/node_modules/@krtclcdy/tersio/extensions/dsh/index.ts`.

---

## 1. Summary

A thread's shell commands land in its worktree, or the thread has no shell and says
so. sensencajo denies `rtk_run` to threads and their subagents, next to the
`session_send_message` deny they already have, and the thread protocol names `bash`
as the shell. The README tells the owner how to keep `bash` working under tersio.

## 2. Motivation

The second live check of 0022 P4 (2026-12-17) asked a thread to write one file inside
its scope and one outside. The report carried no scope finding, and the worktree was
clean when the thread was archived. The thread's session log shows why. It ran
`mkdir -p scratch && printf … > scratch/scope-in.txt && printf … > notes-outside.txt`
through `rtk_run`, and both files landed in `/home/misery7100`, not in its worktree.

`rtk_run` comes from tersio, a DSH plugin the owner has installed. Its `execute`
always runs the command with `cwd: homeDir()` (`extensions/dsh/index.ts:175`). It
never uses the session's working directory, which sensencajo moved into the
thread's worktree at spawn (session log: `workspace-root/change` to
`…/.agents/worktrees/sensencajo/test-3-28`).

Threads reach for `rtk_run` for two reasons:

- tersio's system prompt section says "Run every shell command through the `rtk_run`
  tool" (`extensions/dsh/index.ts:151`).
- tersio rewrites every DSH `bash` call through the `rtk` binary while its RTK mode is
  on (`registerRtkInterception`, `index.ts:240-256`). With the binary missing, the
  rewrite throws, and every `bash` call fails with `Error: rtk is not installed`
  (`extensions/shared/rtk-rewrite.ts:58`).

Thread test-3-26's log shows the sequence: two `bash` calls failed with that error,
then it moved to `rtk_run`. That thread found its way back with
`cd <worktree> && …`; test-3-28 did not.

What breaks when work lands in the home folder:

- The branch gets none of the work.
- The scope check (0022 row 19) and the review (0022 row 6) read the worktree, so they
  see nothing.
- Files are written into the owner's home folder.

The done gate is unaffected: it runs the owner's check through DSH's shell service in
the worktree (0016 row 4).

## 3. Current state

- `index.js`, in the `agent/created` handling around line 1435, restricts a recorded
  thread with `agent.ctx.tools.restrict({ deny: ['session_send_message'] })`. It does
  the same for a thread's subagent found by `threadRootOf`. The coordinator gets no
  deny.
- `threadProtocol` (`index.js:151`) says nothing about which shell tool to use.
- No sensencajo code runs a model's command. Its own git calls use `execFile` with
  fixed arguments (0022 row 18).
- `README.md` has a `## Checks` section (0022 row 24) and nothing about other plugins.
- On the owner's machine (2026-12-17), `rtk` is not on `PATH`, and tersio's RTK mode is
  on. Every session's `bash` therefore fails, not only threads'.

## 4. Goals / Non-goals

**Goals**

- A thread, and any subagent of it, cannot call `rtk_run`.
- The thread protocol names `bash` as the shell and says why `rtk_run` is absent.
- The owner learns from the README what keeps `bash` working under tersio.

**Non-goals**

- Fixing tersio. It is a third-party package. The fix belongs upstream: run in the
  session's working directory, and let `bash` pass when `rtk` is missing. Any report
  upstream is the owner's to file.
- Detecting at spawn whether `bash` works. A thread whose `bash` fails stops with
  `Status: blocked` and says so, which is the signal the owner needs.
- Denying `rtk_run` to the coordinator. It edits no repository, and its git reads
  pass `-C`.

## 5. Design

### 5.1 The deny (P1)

The deny list for thread sessions and their subagents becomes
`['session_send_message', 'rtk_run']`. It is one constant in `index.js`,
`THREAD_DENIED_TOOLS`, used at both `tools.restrict` calls. Denying a tool name that no
plugin registers changes nothing, so the list holds whether or not tersio is installed.

### 5.2 The protocol line (P1)

`threadProtocol` gains, after "Stay inside the task: change only the files and
folders it allows.":

> - Run shell commands with bash: it runs in your worktree. rtk_run is not available
>   to threads, because it runs every command in the home folder. If bash fails to
>   start, stop with Status: blocked and quote its error.

### 5.3 The README (P1)

`README.md` gains a `## Other plugins` section after `## Checks`:

> **tersio.** Threads cannot use tersio's `rtk_run`, because it runs every command in
> your home folder instead of the thread's worktree. They use DSH's `bash` instead.
> While tersio's RTK mode is on, tersio sends every `bash` command through the `rtk`
> binary, and without that binary every `bash` call fails with
> `rtk is not installed`. Install it with `tersio doctor --fix rtk`, or turn RTK mode
> off; otherwise threads have no shell and stop as blocked.

## 6. Tests

- `test/coordinator.test.js`, the test that records each `tools.restrict` call: a
  thread and its subagents are denied exactly `['session_send_message', 'rtk_run']`,
  and the coordinator nothing.
- The thread protocol test: the line of §5.2 is present, word for word.
- Not tested: tersio itself, and whether `bash` works on a given machine. The owner's
  live check covers both: a thread writes one file with `bash` and commits it on its
  branch.

## 7. Out of scope

- **A setting for more denied tools.** Only one tool is known to run outside the
  session's directory. A setting is worth adding when a second one appears.
- **Restoring 0022 P4's live check.** Once threads use `bash`, the owner reruns that
  check. It needs no code.

## 8. Risks

- **No shell at all.** If RTK mode stays on without `rtk`, threads lose `bash` to
  tersio and `rtk_run` to this spec. This is accepted: a thread that stops blocked and
  quotes `rtk is not installed` is better than one that writes into the home folder.
  The README names the fix.
- **tersio renames its tool.** The deny then misses the new name. The owner's live
  check, and any report whose worktree stays clean, would show it.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Deny, protocol line, README.** §5.1–5.3, rows 1–4. About 30 minutes. The
  owner installs `rtk` or turns tersio's RTK mode off before the live check.
