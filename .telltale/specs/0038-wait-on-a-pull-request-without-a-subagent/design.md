# Spec 0038 — Wait on a pull request without a subagent

- **Status:** ✅ Implemented — phase 1 built 2026-12-21: the coordinator calls sensencajo_watch_pull_request and ends its turn; sensencajo follows the pull request through DSH's forge with no model and tells it once, when it settles, merges, closes or 2 hours pass; waits survive a reload, and the rules say never to start a subagent that waits. Seen live on forze: 54 watches and 106 messages.
- **Scope:** To learn when a pull request's checks and review bots are done,
  forze's coordinator starts a read-only subagent that sleeps and polls `gh` for
  up to 50 minutes. This spec gives the coordinator a tool instead:
  `sensencajo_watch_pull_request`. sensencajo watches the pull request through
  DSH's forge, with no model involved. It sends the coordinator one message when
  the pull request settles, merges or closes, or after 2 hours. The coordinator's
  rules say to use the tool and never a waiting subagent.

  It touches:
  - `index.js`: the tool, the watch, re-arming at start, the coordinator's rules,
    one stats counter.
  - tests.

  Contract changes:
  - Projects gain `prWaits`.
  - Stats gain `prWaits`.

  Not covered:
  - Fetching or summarizing review comments. A thread reads its own pull request
    (0031 P1), and a subagent can still be asked for counts and a verdict.
  - 0005's rounds, which stay as they are for pull requests sensencajo opened.
- **Related:**
  - 0005 (`watchPullRequest`, `considerRound`: the forge watch and the 5-minute
    quiet rule this reuses).
  - 0024 (coordinator subagents are read-only).
  - 0033 (a rollover no longer waits for subagents).
  - DSH's forge, `@deepseek-ai/dsh-experimental-forge` (the "Change requests &
    worktrees" plugin, on in the owner's web profile).

---

## 1. Summary

The coordinator calls `sensencajo_watch_pull_request({ url })` and ends its turn.
sensencajo follows the pull request through `forge.watch`. When the pull request:

- has no pending checks and has been quiet for 5 minutes,
- merges or closes,
- or still hasn't settled after 2 hours,

sensencajo sends the coordinator one line: state, checks (naming failed ones),
unresolved review threads, review decision, mergeability and head commit. Then
the watch ends.

## 2. Motivation

From the forze session logs of 2026-12-20 and 2026-12-21:

- **35 watcher subagents** ("watcher-1190-r2 | Watch PR #1190 convergence", and
  others). Each was told to "Poll every ~4 minutes, up to ~45 minutes total (sleep
  between polls; use `gh pr checks`, `gh pr view --json …`, and a graphql
  reviewThreads count)".
- **They ran 551 tool calls over 16.6 hours** and read 20.9M input tokens. Most
  calls were `sleep 300` followed by `gh` polls.
- **For 5.7 hours a watcher was the only thing running** in the project.
- **They blocked the old rollover.** Before 0033, a coordinator with running
  subagents never rolled over. forze's coordinator reached 350K tokens partly
  because a watcher was almost always running.

The wait is spent on GitHub, not on any model. DSH's forge already polls pull
requests and gives `checksRollup`, `unresolvedThreads`, `reviewDecision`,
`mergeability`, `state`, `headSha` and `updatedAt` in one snapshot
(`dsh-experimental-forge` `ChangeRequestSnapshot`). 0005 uses it this way.

## 3. Current state

- **The coordinator's rules** (`index.js` `coordinatorBrief`) say to keep pull
  request output out of its context through a subagent. They also say "Start a
  subagent first only to decide whether a round is needed, and ask it for counts
  and a verdict, not the comments". They say nothing about waiting, so the
  coordinator built watchers.
- **0005's watch** (`index.js` `watchPullRequest`, `considerRound`) follows only
  pull requests that sensencajo opened for a resolved thread. It needs
  `project.pullRequests`, which forze has off. It acts on a snapshot only after
  5 quiet minutes (`QUIET_MS`) with no pending checks.
- **The forge service** gives:
  - `forge.changeRequestFromUrl(url)`, which returns a ref, or undefined;
  - `forge.watch(ref, (update) => …)`, which returns a stop function and calls
    back on each poll with `update.snapshot`;
  - `forge.fetchChecks(ref, signal)`.

## 4. Goals / Non-goals

**Goals**

- Waiting on a pull request costs no model calls.
- The coordinator hears once, when there is something to act on.

**Non-goals**

- **Deciding what to do next.** The coordinator still decides whether a round is
  needed.
- **Watching pull requests from other repositories' forges.** Only what DSH's
  forge reads.

## 5. Design

### 5.1 The tool

`sensencajo_watch_pull_request`, registered on coordinators beside the other
sensencajo tools.

- **Parameters:** `{ url: string }`, a pull request's URL.
- **Description:** `Have sensencajo watch one pull request and tell you once its
  checks are done and it has been quiet for 5 minutes, or it merges or closes, or
  2 hours pass. Costs no model calls; end your turn after calling it.`

**Refusals,** in this order:

1. No forge service:
   `watching a pull request needs DSH's Change requests & worktrees plugin; ask the owner to turn it on`
2. `forge.changeRequestFromUrl(url)` returns undefined:
   `{url} is not a pull request DSH's forge can read`

**If the URL is already watched for this project,** the tool returns
`already watching {url}`.

**Otherwise** it stores `project.prWaits[url] = { at: Date.now() }`, starts the
watch (§5.2), counts `prWaits` for the project, and returns:

> `watching {url}: sensencajo will tell you once its checks are done and it has
> been quiet for 5 minutes, or it merges or closes, or 2 hours pass`

### 5.2 The watch

On each `update.snapshot`, the watch reports when the first of these holds:

1. **Merged or closed:** `snapshot.state !== 'open'`.
2. **Settled:** `snapshot.checksRollup !== 'pending'`, and
   `Date.now() - Date.parse(snapshot.updatedAt) >= QUIET_MS` (5 minutes, the same
   constant 0005 uses).
3. **Timed out:** `Date.now() - prWaits[url].at >= 2 hours`.

When `checksRollup` is `'failure'`, the failed checks are those in
`snapshot.checks` with state `failure` or `cancelled`. If that list is empty or
`checksTruncated`, `forge.fetchChecks` supplies them, as `considerRound` does.

### 5.3 The message

One message goes to the project's current coordinator, with
`followupTo(coordinatorSessionId, userMessage(text, 'sensencajo-pr-wait'))`:

> `Pull request #{number} ({url}) {why}: checks {rollup}{failed}, {k} unresolved
> review threads, review {reviewDecision}, {mergeability}, head {sha7}.`

- **`{why}`** is one of:
  - `has settled`
  - `was merged`
  - `was closed`
  - `has not settled after 2 hours`
- **`{failed}`** is ` (failed: {names})` when `{rollup}` is `failure`, with up to
  5 names joined with `, `, then `and {n} more`.

After the message is handed over:
- the watch stops;
- `prWaits[url]` is deleted.

If the send fails:
- the entry stays;
- sensencajo logs
  `sensencajo: pull request {url} not reported to the coordinator, tried again at the next poll: {error}`.

A project that is archived, or that has no coordinator, drops the entry without a
message.

### 5.4 After a reload

At start, once the forge service is available, each `prWaits` entry younger than
2 hours is watched again. Older ones send their `has not settled after 2 hours`
message on the first snapshot.

### 5.5 The coordinator's rules

**A line under "A thread's task"**, right after the pull request line that ends
"Start a subagent first only to decide whether a round is needed…":

> `- To wait for a pull request's checks or reviews, call
> sensencajo_watch_pull_request with its URL and end your turn; sensencajo tells
> you once it settles. Never start a subagent that waits, sleeps or polls.`

## 6. Tests

`test/coordinator.test.js`, with a fake forge:

1. **Settled.** A watched pull request whose snapshot has checks `success` and an
   `updatedAt` 6 minutes old sends one message with `has settled`. The entry is
   gone and the watch is stopped.
2. **Not yet.** Pending checks, or an `updatedAt` 2 minutes old, sends nothing.
3. **Failed checks.** A `failure` rollup names the failed checks.
4. **Merged.** A `merged` state sends `was merged` at once.
5. **Timed out.** After 2 hours, `has not settled after 2 hours`.
6. **Refusals.** No forge, a URL the forge can't read, and a second call for the
   same URL each give their text.
7. **Reload.** A start with an entry 30 minutes old watches it again.
8. **A failed send** keeps the entry and logs the warning.
9. **The rules** carry the line.

## 7. Out of scope

- **Waking the thread instead of the coordinator.** The coordinator decides
  whether a round is needed and which thread does it. A pull request that
  sensencajo opened already goes to its thread (0005).
- **Denying `sleep` to subagents.** A tool cannot tell a wait from a real
  command. The rule line and the tool are enough to try first. The dogfood
  read-out will show whether watchers stop.

## 8. Risks

- **The coordinator keeps starting watchers.** The read-out counts watcher
  subagents against `prWaits`. A rule that is ignored becomes a spec for a guard.
  Accepted for now.
- **A bot that posts more than 5 minutes after checks finish** lands after the
  message. The coordinator can watch again. Accepted.
- **The forge's polling interval** sets how late the message comes. That is DSH's.
  Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The tool, the watch, the rule.** All of §5, rows 1–7.
