# Spec 0051 — The review brief carries the change and what it touches

- **Status:** 📝 Draft
- **Scope:** the review brief holds the diff itself, a map of who uses what the
  change edits and which like-named files define the same names, and asks for
  defects no criterion names; threads and reviewers are told to ask for all
  they need next in one step. It touches `index.js`, `store.js`, a new
  `changemap.js`, `package.json` and tests. Contract changes: a longer brief; a
  reviewer's `defect:` line counts as a departure. Not covered: a map for a
  new thread (P2, not built), marks in the code itself.
- **Related:** 0022 rows 6 and 7 (brief, record); 0037 rows 6 and 8 (later
  reviews); 0047 (who runs the review); 0049 (review rules); 0036 rows 2 and 6.

---

## 1. Summary

The reviewer starts with the change and its surroundings in front of it,
instead of spending most of its steps on finding them.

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

What others measured: links worked out from the code help agents find the
right files (arXiv 2605.16352, 12 to 14 points); text about the code beside it
did not help them fix issues (arXiv 2609.31587), and where it had gone stale it
misled them without their noticing (arXiv 2612.33345). So the map is computed
at each review and never stored.

## 3. Current state

- `store.js::reviewBrief` names the worktree and the base commit and tells the
  reviewer to run `git diff` itself.
- `parseReview` counts lines that start with contradicts, omits, adds, settles
  or weakens as departures.
- DSH's read tool returns 50 KB or 2,000 lines at once.

## 4. Goals and non-goals

Goals: fewer steps per review; defects and missed like places are asked for.

Non-goals: understanding a language. The map is git and names; what it cannot
see it leaves out.

## 5. Design

### 5.1 The change

After the lines on the worktree, the brief carries the diff with 8 lines of
context, source files first, then documents, then tests, whole files as long
as they fit in 36,000 characters. Those that do not fit are named, with the
command that shows them. Files the owner has reviews skip come last. A later
review carries what changed since the last one instead, and still names the
command for the whole.

### 5.2 What it touches

A program works it out from the worktree with git alone:

- for each changed source file, the functions, methods and classes around the
  changed lines, innermost first;
- for each such name, where else the repository uses it, which documents
  mention it and which tests do. A name used in more than 15 source files is
  left out, since it says nothing;
- files elsewhere with the same file name that define the same names and were
  not changed.

7,000 characters at most. The brief then says: `For each like-named file and
each use listed, decide whether the change had to reach it too, and name each
one it missed.`

### 5.3 Defects

One more line asks for each defect the change has or leaves in the code it
edits, whether or not a criterion names it, as `defect: what goes wrong and
when, path:line`. It counts as a departure.

### 5.4 One step, many reads

The brief and the thread's rules say to ask for every file and search needed
next in one step.

### 5.5 When it cannot be made

Any failure leaves the part out, and the brief says how to read the change, as
today.

## 6. Tests

1. Real repositories: the names around changed lines in Python, JavaScript and
   Go; uses, documents and tests; a common name left out; like-named files, the
   changed ones not among them; the limits.
2. The brief: the diff's order and limit, the files left out, a later review's
   delta, a failure of git.
3. `parseReview` and the report's Review part take `defect:` lines.
4. The two rules' lines.

The replay of 25 December 2026: twelve commits our review had held and a bot
then faulted, 29 known defects, five versions of the brief. Its result goes
into this spec's log and may change §5.

## 7. Out of scope

- **A parser or a language server.** Measured elsewhere, a language server
  usually costs agents tokens (arXiv 2608.13568).
- **Marks written into the code.** The replay tests them.

## 8. Risks

- **A longer brief costs its length in every later step.** About 10,000 tokens
  at most, read from the cache, against the steps it saves. The replay
  measures it.
- **More findings, some wrong.** The coordinator judges them, as it does now.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The brief.** All of §5.
- **P2 — A map for a new thread.** What a contract's scope holds: its files,
  their functions and who uses them, in the thread's first message. Not
  started; it waits for the replay.
