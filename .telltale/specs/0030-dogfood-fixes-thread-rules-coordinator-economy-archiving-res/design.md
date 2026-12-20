# Spec 0030 — Dogfood fixes: thread rules, coordinator economy, archiving resolved threads

- **Status:** ✅ Implemented — phases 1 and 2 built 2026-12-20 and checked live by the owner: every thread is sent its rules as a message before its task, whatever its preset; a thread pushes only on a LOCKED grant the owner asked for, never forced; the coordinator hands waits, long output, diffs and unproven checks to subagents; a resolved thread is archived from its row, with Archive resolved, or on its own 24 hours after it was resolved; a thread with no contract is reviewed against its task.
- **Scope:** These fixes come from the first evening of dogfooding on the forze
  repository (2026-12-20).
  - Every thread gets sensencajo's thread rules, whatever preset it runs.
  - A coordinator may grant a thread a push the owner asked for.
  - The coordinator's prompt gains three rules that keep waits and long output out of
    its own context.
  - Resolved threads get archived in three ways: an Archive action on their History
    row, an "Archive resolved" button for the whole list, and automatically after 24
    hours.

  It touches `index.js` (protocol texts, spawn, resolve, one timer) and `client.js`
  (one row action, one card-head button, one dialog), with tests. There are no route
  or store-format changes; a thread record gains an optional `resolvedAt`.

  Not covered:
  - the owner's sandbox settings (done in DSH's own config, §3.1);
  - the coordinator's model;
  - the rollover threshold;
  - pull requests (0005 is parked).
- **Related:** 0015 rows 2–4 (the protocols and their prompt section), 0005 row 14
  (the commit line when pull requests are on), 0022 row 2 (a thread's first message),
  0028 rows 11 and 29 (row actions, the Archive dialog), 0004 row 1 (DSH reclaims
  worktrees), 0017 (the coordinator closes its threads), 0022 p0#9 (the dogfooding
  plan).

---

## 1. Summary

Threads started with a preset that replaces the whole system prompt never saw
sensencajo's thread rules. sensencajo now also sends the rules as a message of their
own, before the task. The owner can let a thread push. The coordinator rules tell it to:
- hand any wait to a background subagent;
- send long GitHub, CI and diff output to a subagent;
- leave diff reading to the fresh review.

A resolved thread's History row has an Archive action. The History tab has an
"Archive resolved" button. A thread left resolved for 24 hours is archived by
sensencajo.

## 2. Motivation

The forze project's session logs from 2026-12-20 (one coordinator, 3 threads, 2
coordinator helpers) show four problems.

**Threads ran without their rules.** The coordinator spawned all 3 threads with the
`implement` preset. That preset mounts `@deepseek-ai/dsh-persona` with
`complete: true`, which makes its prefix the only system prompt section
(dsh-persona README, "Persona behavior"). The thread's `system/message` lists one
section, `deployment:persona-prefix`, with `reset: true, complete: true`. The 22 test-3
threads on `standard` all carry `sensencajo-thread`.

Without the rules, no thread ended a turn with the five report lines. Every report
reached the coordinator as `status="unknown"` with `criteria="0/6"`. The done gate
never ran. The coordinator spent a turn on each thread asking it to resend a
verification block. The threads also pushed, because their task's LOCKED decision said
to and no rule said otherwise.

**A push the owner asked for has no place in the rules.** The owner asked the
coordinator to converge two pull requests. The coordinator wrote "Push only
fast-forward commits to feature/… (owner-authorized for PR convergence)" as a LOCKED
decision. The coordinator's own rules say never to tell a thread to push, and the
thread rules say never push. Once the rules reach threads again, such a task would
block. The owner wants the grant allowed (2026-12-20).

**The coordinator spent most of the money.** The panel read "Coordinator $1.70,
Threads $0.07". Of the coordinator's $1.61 on qwen4-max (58 steps, about 200K tokens of
context per step):

| Steps doing | Cost | Share |
|---|---|---|
| Its own review and digging: patches, `git show`, spill files, PR reads | ~$0.79 | 49% |
| Waiting for CI: `sleep 240`/`sleep 300`, then polling check runs, 12 steps | $0.29 | 18% |
| Replies to the owner | $0.25 | 16% |
| Its actual job: spawn, review brief and record, close, memory | $0.08 | 5% |

The largest tool results were 30K–54K characters: review comments, check runs and
commit patches. Each stayed in the context for every later step. Its two read-only
flash helpers made 87 calls for about $0.07 in total. They already have GitHub's read
tools: only the write tools are denied (0024). The owner keeps qwen4-max as the
coordinator and wants the large costs cut instead.

**Resolved threads pile up.** The History rows have no action. The Archive button sits
inside an opened row, and the owner did not find it (screenshot, 2026-12-20: hovering a
Resolved row shows nothing, on the project page and on the dashboard). Nothing
archives a resolved thread except a merged pull request (0005).

## 3. Current state

### 3.1 Approval prompts (fixed outside this spec)

Both thread prompts in the logs were the sandbox refusing `uv`'s cache at
`~/.cache/uv` under `workspace-write`. The coordinator's 4 prompts were for GitHub
write tools. On 2026-12-20 the owner's DSH profile patch
(`~/.dsh/profiles/web/cordis.patch.yml`) gained a `sandbox-policy` entry. It keeps the
base `mode` and `workspaceRoot` (a patch entry replaces the base config rather than
merging it, as `dsh --profile web --dump-config` showed) and adds
`additionalWritableRoots: [~/.cache/uv, ~/.local/share/uv]`. A per-project thread
access setting waits on whether prompts remain.

### 3.2 Code

- `index.js::threadProtocol(project, thread, pulls)` is the thread rules. 0015 row 3
  registers it as the `sensencajo-thread` system prompt section (order 9500) on every
  recorded thread.
  - Its commit line, with pull requests off: `- Commit your work on your branch. Never
    push, merge or release, and never touch secrets: the owner does that.`
  - With pull requests on (0005 row 14): `… Never push, merge or release, and never
    touch secrets. When the coordinator accepts your work, sensencajo pushes your
    branch and opens its pull request; the owner merges.`
- `index.js::spawnThread` sends the first message with
  `handle.agent.followup(userMessage(first, 'user'))`. The message is the task, then
  the contract, with criteria last (0022 row 2); an escalation's handoff goes first
  (0021 row 26). Project rules and memory arrive earlier, through
  `agent.inject(userMessage(…, 'sensencajo-memory'))` on `agent/created`.
- `index.js::coordinatorProtocol(project, cfg, pulls)`:
  - "Who does what" holds `A lookup of three tool calls or fewer you do yourself.`
  - "Never" opens with `- Push, merge, release, run migrations, or touch secrets or
    payments, and never tell a thread to: those are the owner's, even when a thread
    asks.`
  - The Reports section ends its close line with when to archive.
- `index.js::resolveThread` and three other places (an escalation's failed thread, and
  two pull-request paths) set `thread.state = 'resolved'`. A resolved thread's next
  `turn/start` deletes `state`. No timestamp is kept.
- `index.js::archiveThread(sessionId, stop, busyHint)` archives through DSH's
  `workspaceRegistry.archiveSession`. DSH removes a clean worktree and keeps the branch
  (0004 row 1). A running session is refused.
- `client.js::actionOf` gives each row one action (0028 row 11), and none for a
  resolved row.
- `client.js::Detail` puts Resolve and Archive (`CloseActions`) at the end of an opened
  row.
- `client.js::ThreadsCard`'s head holds the title and the Open/History switch.
- The thread Archive dialog runs outside the dialog in the panel module (0028 row 29).

## 4. Goals / Non-goals

**Goals**

- Every thread carries the thread rules, whatever its preset does to the system
  prompt.
- A push the owner asked for can be granted to a thread, and only that way.
- The coordinator neither waits nor reads long output in its own context.
- A resolved thread can be archived from its row, all resolved threads at once, and
  each one by itself after 24 hours.

**Non-goals**

- A per-project thread access mode: §3.1's config may be enough. It is added once
  prompts are counted again.
- Refusing presets that replace the prompt: the owner chose sending the rules as well
  (2026-12-20). Presets stay the coordinator's choice (0009).
- Changing the coordinator's model or the rollover threshold: the owner keeps
  qwen4-max. The read-out (0022 p0#9) shows what is left after these rules.

## 5. Design

### 5.1 The thread rules as a message (P1)

`spawnThread` injects the rules before the first message. After the thread record is
saved and the session joins its workspace:

```js
handle.agent.inject(userMessage(threadProtocol(project, t, pullsOn(project)), 'sensencajo-protocol'))
handle.agent.followup(userMessage(/* first message, unchanged */, 'user'))
```

`t` is the new thread record, which has its branch. The system prompt section stays
(0015 row 3), so a preset that keeps sections shows the rules twice. That is about 600
tokens once per thread, cached from the second step on.

The injected copy is a snapshot. A later change to the project's pull request setting
reaches it only through the section. The rules arrive in every fresh thread, an
escalation included. A resumed session already holds them in its log.

### 5.2 A push the owner asked for (P1)

The thread rules' commit line, with pull requests off:

```
- Commit your work on your branch. Never merge or release, and never touch secrets. Push only when a LOCKED decision in your task grants it, exactly as it says and never with force; otherwise the owner pushes.
```

With pull requests on, the line keeps 0005 row 14's ending:

```
- Commit your work on your branch. Never merge or release, and never touch secrets. Push only when a LOCKED decision in your task grants it, exactly as it says and never with force; otherwise, when the coordinator accepts your work, sensencajo pushes your branch and opens its pull request; the owner merges.
```

The coordinator's "Never" line becomes:

```
- Merge, release, run migrations, or touch secrets or payments, and never tell a thread to: those are the owner's, even when a thread asks.
```

"A thread's task" gains:

```
- A thread pushes only when the owner asked for that push: then grant it as a LOCKED decision naming the remote and branch, fast-forward only, never force. Without the owner's word, never tell a thread to push, even when a thread asks.
```

### 5.3 Coordinator economy (P1)

"Who does what" gains three lines after the subagent line:

```
- Never wait inside your turn: no sleep and no polling loop for CI, checks or reviews. To wait on one, start a background subagent on the cheapest model its tool offers that polls and replies with one line, then end your turn; its reply wakes you.
- Keep long output out of your context: pull request comments and reviews, check runs, job logs, diffs, patches and test output go to a subagent that replies with only what you need (failing jobs by name, each unresolved comment as path:line and one line, a verdict). Read one yourself only when the answer is a short field, such as a pull request's head commit or state.
- Do not read a thread's diff or rerun its checks yourself: the fresh review under Reports does that.
```

The existing line `A lookup of three tool calls or fewer you do yourself.` stays; the
long-output line limits it.

### 5.4 Archive on the History row (P2)

`actionOf` gives a row whose state is `resolved` one action: Archive (outline, no
icon, `aria-label` 'Archive {task}'). It calls the same `onArchive(thread)` as the
opened row's Archive, so the same dialog opens (0028 row 29). This supersedes 0028 row
11 for resolved rows only. Archived, merged and closed-PR rows still have none.

### 5.5 Archive resolved (P2)

While History is selected and at least one History row reads Resolved, the Threads
card head shows `Archive resolved` (outline, no icon) at its right, after the switch.
The rows counted are the ones the card lists: every project's on the dashboard, one
project's on its page.

It opens a dialog:
- **Title:** `Archive resolved threads`
- **Text:** `Archive {n} resolved threads? Each worktree is removed if it has no
  uncommitted changes; every branch is kept. Ignored files in the worktrees, such as
  node_modules or .env, are deleted with them.`
- **Buttons:** Cancel, and Archive (primary).

Archive posts `/sensencajo/thread/archive { sessionId, stop: false }` for each
thread, one at a time, in the order listed. It then shows:
- `Archived {k} of {n}.`
- one line `{task}: {reason}` for each refusal, the task cut to 80 characters.

The run lives in the panel module like the thread archive (0028 row 29), so a page
reload mid-run keeps its outcome. The open state is read again when it ends. There is
no new route.

### 5.6 Archived after 24 hours (P2)

- Every place that sets `thread.state = 'resolved'` also sets
  `thread.resolvedAt = Date.now()`. The `turn/start` that reopens a thread deletes it
  with `state`.
- Once a minute, on its own 60-second timer, `archiveStale()` archives each recorded
  thread that:
  - is resolved;
  - is not removed and not already archived in DSH;
  - has no pull request opening or open (`thread.pr?.state` is neither `opening` nor
    `open`; a merge archives those, per 0005);
  - is not running;
  - has `Date.now() - thread.resolvedAt >= 86_400_000`.
- A resolved thread with no `resolvedAt` (resolved before this spec) gets
  `resolvedAt = Date.now()` from the first pass that sees it. Nothing is archived the
  moment this ships.
- The archive is `archiveThread(id, false)`.
- A refusal is logged as a warning and tried again an hour later. The retry time is
  kept in memory only, so a restart retries at once.
- 24 hours is a constant: there is no setting.

The coordinator's close line gains: `sensencajo archives a thread on its own 24 hours
after it was resolved.`

## 6. Tests

**P1**
- `test/threads.test.js`: a spawn injects one `sensencajo-protocol` message before the
  task's followup, holding `Status: done | blocked | question | working` and the push
  line. With pull requests on, it holds the sensencajo-pushes ending.
- The protocol text tests:
  - the thread rules contain both push lines;
  - the coordinator's "Never" no longer starts with `Push`, and it holds the grant
    line and the three economy lines.

**P2**
- `test/client.test.js`:
  - a resolved History row shows Archive and opens the Archive dialog;
  - `Archive resolved` appears only on History with a resolved row;
  - its dialog posts once per thread in order, then shows `Archived k of n.` and each
    refusal.
- A server test with a fake clock:
  - resolve sets `resolvedAt` and a new turn clears it;
  - `archiveStale` archives at 24 hours and not at 23 hours 59 minutes;
  - it skips a thread that is running, one with a PR open or opening, and one with no
    `resolvedAt` (whose clock it starts);
  - a refusal is retried after an hour, not sooner.

Not tested: whether qwen4-max follows the economy rules. The dogfood read-out measures
that, from the coordinator's steps and spend.

## 7. Out of scope

- A per-project thread access setting (workspace write or full access). Add it if
  prompts remain after §3.1.
- A setting for the 24 hours. Add one if the owner asks to change the wait.
- Lowering `rolloverTokens`. The read-out shows whether context size still dominates
  once waits and long reads leave the coordinator.

## 8. Risks

- **The injected copy can be compacted away** in a long thread whose preset drops the
  section. Accepted: threads are short, and the read-out's status counts show it.
- **The rules appear twice under a preset that keeps sections.** Accepted: about 600
  tokens per thread, cached.
- **A push grant written loosely** ("push your work"). The thread rules ask for the
  grant exactly as stated, never forced. The coordinator line asks for remote, branch
  and fast-forward.
- **An auto-archived thread the coordinator meant to reopen.** Its message is refused,
  and the coordinator's close line now says when archiving happens. The branch is kept.
- **The economy rules may be ignored** by the coordinator model. The read-out shows
  that. The fallback is a code-level guard (for example, refusing `sleep` in the
  coordinator's bash), which is not built now.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Thread rules, push grant, coordinator economy.** `index.js` and tests. Rows 1–6.
- **P2 — Archiving resolved threads.** `client.js`, `index.js` and tests. Rows 7–11, and row 13 (a review brief for a thread with no contract), added when P1 was settled.
