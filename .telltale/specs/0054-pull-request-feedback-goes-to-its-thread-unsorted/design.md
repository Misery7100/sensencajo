# Spec 0054 — Pull request feedback goes to its thread unsorted

- **Status:** 🚧 In progress — phase 1 built 2026-12-26: a followed pull request with something to fix names its thread, and the coordinator passes it on at once with no helper to sort it; the thread reports each finding it left and why. Next: a live check on forze after a DSH restart.
- **Scope:** who sorts a pull request's findings before a thread fixes them. It
  touches the coordinator's and the threads' rules and the message of a followed
  pull request in `index.js`, and tests. Contract changes: that message may gain
  a sentence. Not covered: sending rounds without the coordinator, finding the
  defects before the pull request.
- **Related:** 0031 rows 1 and 2 (a thread reads its pull request itself); 0042
  (the settled message); 0052 (a kind of defect that comes back); 0005 rows 9 to
  12 (rounds for pull requests sensencajo opened, unchanged).

---

## 1. Summary

When a followed pull request has something to fix, the coordinator passes it to
its thread at once. No helper sorts the findings first; the thread judges them,
as it already has to.

## 2. Motivation

forze, 20 to 26 December 2026: 63 messages about a pull request brought failed
checks, a conflict or open review threads. 47 were passed on to a thread, 40 of
the first 46 after a helper had sorted the findings. Passing them on cost $3.77:
$1.29 for the coordinator's turn that started the helper, $0.95 for the helpers
and $1.53 for the turn after them. The messages then told the thread that the
sorting was "untrusted" and to read and verify every finding itself.

Without the helper, up to $2.48 of that goes. The fixing itself costs more and
stays.

The coordinator's judgement did matter at times: it held #1266 for a redesign
and moved architecture findings to issues. So it keeps its place in the chain.

## 3. Current state

- `coordinatorProtocol`, A thread's task: 'Start a subagent first only to decide
  whether a round is needed, and ask it for counts and a verdict, not the
  comments.' Who does what: comments and reviews go to a subagent.
- `threadProtocol` tells a thread to read its pull request's comments, reviews
  and check runs itself and to check each finding against the code. It does not
  say what to do with a finding it leaves.
- The settled message names the pull request's thread only on a merge or close.

## 4. Goals / Non-goals

**Goals**

- A round reaches the thread in the coordinator's first turn, with no helper.
- What a thread left unfixed is in its report, with the reason.

**Non-goals**

- Rounds that skip the coordinator. They would save up to $1.29 more, but the
  coordinator could no longer hold one back.

## 5. Design

### 5.1 The settled message

When a followed pull request settles with failed checks, a conflict or
unresolved review threads, and a thread of the project holds its branch, the
message ends with the sentence of row 1. A resolved thread counts: a message
reopens it. A removed or archived one does not.

### 5.2 The rules

Rows 2 and 3 give the coordinator's lines, row 4 the thread's. A held round is
the coordinator's choice, for a reason it already has.

## 6. Tests

- The sentence appears for failed checks, for a conflict and for unresolved
  threads; not for a green pull request, not on a merge, not when no thread
  holds the branch or its thread is archived.
- The rules read as in the rows.

Not tested here: that the coordinator follows the rules. The logs of the next
days on forze show it.

## 7. Out of scope

- A review that requests changes with no open thread. Such a review often
  belongs to an older commit, so the coordinator decides.

## 8. Risks

- **A thread fixes something that should have gone to an issue.** Row 4 has it
  leave what is outside its task and say so.
- **A thread starts a turn for findings that are all stale.** Accepted: a flash
  turn costs about what the helper did.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Pass it on.** Rows 1 to 4.
