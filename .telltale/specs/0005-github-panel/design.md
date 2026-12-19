# Spec 0005 — Thread pull requests

- **Status:** 🚧 In progress — phase 1 built 2026-12-19 and checked live by the owner: with a project's pull requests setting on and DSH's Change requests & worktrees plugin there, resolving a thread pushes its branch to origin and opens its pull request, bound to the thread's session and watched; a merge archives the thread; threads are denied GitHub's write tools. Phase 2 built 2026-12-19, live check pending: failed checks, conflicts and unanswered review comments go back to the thread in up to 3 rounds, and its fixes and replies land on GitHub. Next: the panel's rows and Pull requests card (P3). Depends on 0001, 0004, 0028.
- **Scope:** A thread's accepted work becomes a pull request without the owner
  touching git:
  - When a thread is resolved, sensencajo pushes its branch and opens its pull
    request.
  - Failed checks, merge conflicts and review comments, from people or AI
    reviewers, go back to the same thread, up to 3 rounds. sensencajo pushes each
    fix and posts the thread's replies.
  - The owner merges. A merged pull request archives its thread.
  - The panel shows each pull request on its thread's row (canvas artboard
    "G2 · PR on its thread's row"). The project page gains a Pull requests card
    for the project's other pull requests (artboard "G3 · Pull requests card").

  It is off by default, per project. Touches `index.js` (most of the work),
  `client.js` (rows, the card, one Settings checkbox), `store.js` (the command
  key) and their tests. Contract changes:
  - `store.json` projects gain `pullRequests`; threads gain `pr`.
  - `/sensencajo/state` gains each thread's `pr` and, per project, `pulls` (the
    Pull requests card).

  No new session event types (0001 row 2): bindings are DSH's own forge records.
- **Related:**
  - DSH's forge, `@deepseek-ai/dsh-experimental-forge` with
    `-forge-github` and `-forge-session`. It reads pull requests through the
    host's signed-in `gh` and binds them to sessions. The owner turns it on as
    "Change requests & worktrees" on DSH's Plugins page.
  - 0004 (resolve and archive; row 1: sensencajo never deletes a branch), 0016
    (row 1: no model text reaches a shell), 0024 (GitHub write tools denied to
    the coordinator's helpers), 0015 (the protocols), 0026 (pause and the step
    cap), 0028 (rows, the opened row's report text, the project page).
  - The design canvas, https://claude.ai/artifact/PJDi24KoB3jojVhhg6RbP8,
    artboards G2 and G3. The rows' placement in §5.6 replaces the artboards'
    where they differ: the artboards were drawn before failures went back to
    the thread.

---

## 1. Summary

Today a resolved thread leaves a branch in a worktree, and everything after that
is the owner's: push, open the pull request, read CI and review comments, send
them back to a thread by hand, push again. That is most of the remaining manual
work per change, and it breaks autonomous runs: AI reviewers comment within
minutes, and nobody acts on them until the owner looks.

With the setting on, resolving a thread is the hand-off:
1. sensencajo pushes the branch and opens the pull request, as the owner's
   GitHub account, with the report and criteria as its body.
2. It watches the pull request through DSH's forge. Once checks settle and the
   reviewers fall quiet for 5 minutes, any failed check, conflict or unanswered
   review comment goes back to the thread in one message.
3. The thread fixes and commits, and answers each review comment in its report.
   sensencajo pushes and posts the answers as replies.
4. After 3 rounds, or on a question, the row moves to Needs you. When the pull
   request is ready to merge, it moves to Needs you with Open PR. The owner
   merges; the thread is then archived.

## 2. Current state

- Pushing and merging are the owner's. The coordinator protocol says "Push,
  merge, release … those are the owner's, even when a thread asks"
  (`index.js:123`). The thread protocol says "Never push, merge or release"
  (`index.js:182`). Both stay true: sensencajo pushes, not a model.
- The coordinator's spawned helpers are denied GitHub's write tools, such as
  `mcp__github__create_pull_request` and `merge_pull_request` (`index.js:64-68`,
  0024).
- `resolveThread` (`index.js:2653`) sets `state: 'resolved'` and nothing else.
  A resolved thread keeps its session and worktree, and reopens at its next turn.
- A thread record holds `branch`, `worktree`, `dir` and `baseCommit`
  (`index.js:1336-1345`).
- `project.repos` (`owner/repo`) is stored and read by nothing (`index.js:352`).
- DSH's forge offers, on `ctx.forge`:
  - `watch` (a pull request's state, checks, review decision, `mergeReady`,
    unresolved review threads);
  - `fetchChecks`, `readReview` and `writeReview` (a reply to a review thread);
  - `listForViewer` (the signed-in user's `authored` and `review-requested`
    lists, optionally for one repository).

  On `ctx.forgeSession` it offers `track(session, url)`, which binds a pull
  request to a session so DSH's own session panel lists it. It has no call that
  creates a pull request; `gh pr create` does that. Whether a plugin's `ctx`
  reaches `ctx.forge` is unchecked: P1 finds out first.

## 3. Constraints

1. The owner merges. sensencajo never merges, enables auto-merge, closes a pull
   request or force-pushes (row 1).
2. No model runs git or gh for this, and no model-callable tool pushes or posts.
   sensencajo runs them with fixed arguments; model text is only data (row 2).
3. No new session event types (0001 row 2), and no branch or worktree deletion
   (0004 row 1).
4. A round is a thread turn like any other: pause, the step cap and the budgets
   apply.

## 4. Out of scope

- Merging, auto-merge, rebasing, stacked pull requests.
- GitLab. The forge has a GitLab provider, but `gh pr create` is GitHub's.
- Pull requests for work that is not a thread's. The Pull requests card shows
  them, read-only.
- Reviewing pull requests on the owner's behalf.

## 5. Design

The decision rows are in [decisions.yaml](decisions.yaml); the prose below explains them.

### 5.1 The setting

`project.pullRequests`, off by default, set only by the owner. It appears as a
Settings checkbox, "Open a pull request when a thread is resolved", and as
`/sensencajo project edit <id> pullRequests=on|off`. It needs the forge: without
it the checkbox is disabled with a note, and the route refuses `on`.

### 5.2 Opening

On resolve, from any of the three ways in (owner's button, slash command, the
coordinator's close tool), with the setting on:
1. Skip when the branch has no commits after `baseCommit`, or the thread already
   has an open pull request.
2. `git push origin <branch>:<branch>` in the thread's worktree.
3. `gh pr create --head=<branch> --title=<title> --body-file -`, with the body on
   stdin. It opens ready for review, against the repository's default branch.
4. `ctx.forgeSession.track(threadSession, url)`, then watch it.

Resolve returns at once; steps 1–4 run after, and their outcome lands in
`thread.pr`. A failure is shown on the row with Retry PR; nothing retries
automatically.

### 5.3 Rounds

A round starts when all of these hold:
- the pull request is open, no check is pending, and the thread is not working;
- at least one of: a check failed at the head, GitHub reports a conflict, or a
  review thread is unanswered;
- 5 minutes have passed since the last review activity seen.

A review thread is unanswered when it is unresolved and its last comment is not
a sensencajo reply.

The round is one `<pr-feedback>` message to the thread. It carries the failed
checks with their summaries, the conflict and its base branch (fetched first),
and each unanswered review thread with an id. It asks for fixes as commits, and
for one "Replies:" line per review thread.

When the turn ends with `done`, sensencajo pushes, then posts each reply with
`writeReview`, prefixed so it can tell its own replies apart. It never resolves
a review thread. The round's report is recorded but wakes nobody.

### 5.4 Limits and the owner

- At most 3 rounds per pull request. The would-be 4th puts the row under Needs
  you; "Fix again" grants one more.
- A round ending in `question` or `blocked` puts the row under Needs you, as any
  such report does.

### 5.5 The end

- Merged: the thread is archived through `archiveThread`. DSH keeps the branch
  and reclaims a clean worktree.
- Closed unmerged: the thread stays resolved, and History shows "PR closed".

### 5.6 The panel

- **Rows (G2):** a thread with a pull request shows `#<number>` and its PR state
  after its task.
  - Needs you: Ready to merge, PR not opened, rounds used up, a round's question.
  - In progress: Checks running, Awaiting review, Fixing (round k of 3).
  - History: Merged, PR closed.
  - Actions: Open PR always; Retry PR or Fix again where they apply.
- **Pull requests card (G3):** on the project page, below Threads. It lists the
  open pull requests of the project's repositories that the owner authored or is
  asked to review. Each shows its number, title, author, checks and review
  state, and its thread's name when it has one.

## 6. Phasing

- **P1 — open and watch.**
  - First, confirm a plugin reaches `ctx.forge` and `ctx.forgeSession`. If not,
    stop and report: the design needs another source.
  - Then: the setting, pushing and opening on resolve, `thread.pr`, `track`,
    watching, and archive on merge. The state route sends `pr`; the Settings
    checkbox.
  - Live check: resolve a thread and see its pull request on GitHub and in DSH's
    session panel.
- **P2 — rounds.** Feedback, pushing fixes, replies, the 3-round limit, Fix
  again. Live check: a failing check or a review comment comes back to the
  thread, and its fix and reply land on GitHub.
- **P3 — the panel.** Rows and placement (G2), the Pull requests card (G3).

## 7. Rejected alternatives

- **The thread pushes and opens the pull request itself** (`git push`,
  `gh pr create` in its shell). These are model-run commands, run before the
  coordinator's review. The owner chose sensencajo, on resolve.
- **A coordinator tool that opens the pull request.** The coordinator already
  decides acceptance by resolving; a second decision adds a turn for nothing.
- **Failures and comments to the coordinator.** That costs coordinator turns to
  relay what the thread can read directly. The owner chose the thread.
- **Auto-merge, or merge by the coordinator.** The owner merges.
- **A Pull requests tab in DSH's right sidebar (G1).** It is another surface,
  and inside a thread session it repeats DSH's own session panel.
- **The `dsh-github` plugin or GitHub MCP as the source** (this spec's first
  draft). DSH's forge already polls checks, reviews and mergeability and binds
  pull requests to sessions, with no token of sensencajo's own.
- **Resolving review threads after a reply.** That is the reviewer's or owner's
  call; the prefix on sensencajo's replies is enough to stop answering twice.
