# Spec 0051 — The review brief carries the change and what it touches

- **Status:** ✅ Implemented — phase 1 built 2026-12-25: the review brief also asks for defects no criterion names, and a line that says only `none` is no departure. The diff and the code map first planned are not built, since the replay showed no gain. Seen live on forze 2026-12-25: reviews named three real defects, and one said `defect: none`.
- **Scope:** the review brief also asks for defects no criterion names, a
  `defect:` line counts as a departure, and a line that says `none` does not.
  It touches `store.js` and tests. Contract changes: one more line in the
  brief. The first draft also put the diff and a map of the code into the
  brief; the replay in §5.2 showed no gain, so neither is built.
- **Related:** 0022 rows 6 and 7 (brief, record); 0037 rows 6 and 8 (later
  reviews); 0047 (who runs the review); 0049 (review rules); 0036 rows 2 and 6.

---

## 1. Summary

The reviewer is asked for defects as well as for the contract. In a replay of
twelve past reviews that one line raised the known defects found per review
from 2.5 to 8.5 of 29, at the same cost.

## 2. Motivation

From forze's logs, 20 to 25 December 2026:

- Reviewers spend 63% of their cost on steps that only find or read code, in
  1.2 calls a step. Over all sessions that is 22% of all cost.
- Outside bots found 122 things on 35 commits our review had held; 91 were
  fixed later. The brief asks for the contract's criteria and for departures
  from it. It never asks whether the change is wrong in a way no criterion
  names.
- About 8 of 55 rounds were a like place the change had not reached: a second
  client with the same fault, a check the verifier makes and the issuer does
  not, a document that still says the old thing.

The first draft's answer was to put the diff and a map of what it touches into
the brief, since others measured that links worked out from the code help
agents find the right files (arXiv 2605.16352, 12 to 14 points).

## 3. Current state

- `store.js::reviewBrief` names the worktree and the base commit and tells the
  reviewer to run `git diff` itself. It asks for a verdict on each criterion,
  for departures from the contract and for weakened tests.
- `parseReview` counts lines that start with contradicts, omits, adds, settles
  or weakens as departures, `weakens: none` among them. 38 of the replay's 109
  replies hold such a line.

## 4. Goals and non-goals

Goals: defects are asked for; the count of departures counts departures.

Non-goals: a cheaper review. Nothing tried here made one cheaper.

## 5. Design

### 5.1 Defects

One more line asks for each defect the change has or leaves in the code it
edits, whether or not a criterion names it, as `defect: what goes wrong and
when, path:line`. It counts as a departure. A line whose text is `none` counts
as nothing.

### 5.2 The replay

Twelve commits of forze that our review had held and a bot then faulted, with
29 known defects. 110 reviews on the threads' own model, two for each version
and commit, and 12 runs that wrote the marks for version c. I read the replies
under shuffled ids and scored them before opening the key to the versions.
Four reviews are left out: one the provider's content filter stopped, one that
read other copies, and two on a copy whose marks the filter had stopped.

| Version | Cases | Found per review | Cost per review |
| --- | --- | --- | --- |
| t: the brief as it was | 12 | 2.5 of 29 (9%) | $0.095 |
| a: t and the defect line | 12 | 8.5 of 29 (29%) | $0.087 |
| b: a, the diff and the map | 12 | 8.0 of 29 (28%) | $0.112 |
| a, on the cases c has | 11 | 7.0 of 26 (27%) | $0.070 |
| c: a, on code with marks | 11 | 6.5 of 26 (25%) | $0.091 |
| b, on the cases d has | 7 | 5.0 of 17 (29%) | $0.104 |
| d: b and what earlier reviews missed | 7 | 5.0 of 17 (29%) | $0.107 |

- a against t: better on 8 of 12 cases, worse on none (sign-flip test over the
  cases, p = 0.008). b against a, c against a and d against b: no difference
  the test can see (p = 1.0).
- Half of version b's reviewers read the diff again with git, though told not to.
- Version a named 14 different defects outside the key. Reading the code bears
  out 11; the other three are true but minor.
- No version found 10 of the 29.

Limits: twelve cases from one Python project, one model, one reader of the
replies. Some replies named their version or showed it by their line numbers,
so the reading was not fully blind.

## 6. Tests

1. The brief holds the line, with a contract and without one.
2. `parseReview` and the report's Review part take `defect:` lines, and leave
   out `none` lines but not `none of`.

## 7. Out of scope

- **The diff and a map in the brief.** Tested as version b: more cost, no more
  findings.
- **Marks written into the code.** Tested as version c: the same findings, 29%
  more cost per review, and $1.59 to write the marks for twelve commits.
- **A line that asks for many reads in one step.** Not tested, so not added.

## 8. Risks

- **More findings, some wrong.** The coordinator judges them, as it does now.
- **More rework.** A real defect the review names is work the bots used to
  find later. forze shows whether rounds move from the bots to the review.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The defect line.** All of §5.1.
