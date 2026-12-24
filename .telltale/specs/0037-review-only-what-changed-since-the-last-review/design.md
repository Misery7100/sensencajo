# Spec 0037 — Review only what changed since the last review

- **Status:** ✅ Implemented — phase 1 built 2026-12-21: the brief tool records the commit a review sees; a done report that changed nothing since an all-held review, or only files the owner lists under Skip review, carries that review and owes none; a later review reads what changed since first, with the earlier verdicts. Seen live on forze: 4 reports owed no new review and 44 briefs listed what changed; the Skip review list itself has not applied yet.
- **Scope:** Every done report from a thread with a contract owes a fresh review
  (0022 row 8). Every review reads the whole change since the thread's base
  commit. This spec makes a second or later review cheaper:
  - **It remembers** the commit each review saw.
  - **No new review** when nothing changed since that commit, or when only files
    the owner listed under **Skip review** changed. The earlier review carries
    over.
  - **The reviewer starts from the delta** when a new review is owed. The brief
    gives the earlier verdicts, and a criterion the delta does not touch may be
    answered as unchanged.

  It touches:
  - `index.js`: the brief and record tools, where a review becomes owed, the
    project edit route, the coordinator's rules.
  - `store.js`: the brief text, the report text.
  - `client.js`: a Skip review field in project Settings.
  - tests.

  Contract changes:
  - `thread.review` gains `head`.
  - Threads gain `briefHead`.
  - Projects gain `reviewSkip`.
  - Stats gain `reviewsCarried`.
  - A report may carry a `Review:` line.

  Not covered:
  - Skipping a thread's first review.
  - Reviewing threads without a contract less often.
- **Related:**
  - 0022 rows 6–8 (brief, record, review owed).
  - 0031 rows 3 and 5 (the brief in a file, the reply read from the log).
  - 0034 (check files, the owner-only globs pattern).
  - 0036 (the suite runs once).

---

## 1. Summary

sensencajo records the commit each review saw. On the thread's next done report
it lists what changed since that commit:

- **Nothing**, or **only files matching the folder's Skip review globs:** no
  review is owed. The report says why.
- **Anything else:** a review is owed. The brief points the reviewer at the delta
  first and gives the earlier verdicts.

## 2. Motivation

From the forze session logs of 2026-12-20 and 2026-12-21:

- **Review cost.** 58 reviewer runs used 110.6M input tokens (15% of all) and
  about 1.9M each.
- **Review time.** For 5.0 of the 29.4 hours, a reviewer was the only thing
  running.
- **Rounds.** forze-13 and forze-14 had 12 review rounds each, forze4 had 8.
- **Small deltas reviewed in full.** Many late rounds changed almost nothing.
  forze-14's round 5 checked only a push: "rounds 3-4 accepted content … content
  identity verified". A forze-13 round's delta was "test file only (+108)". Other
  rounds answered review bots with a CHANGELOG line. Each one still re-read the
  full change since the base commit and re-ran its checks.

## 3. Current state

- **A review becomes owed** at `index.js:2354`. A done report, not a pull request
  round, from a thread with a contract and no failed check sets
  `thread.reviewOwed = turn`. `reviewOwed(thread)` (`index.js:3016`) is true while
  `(thread.review?.turn ?? 0) < thread.reviewOwed`. Resolving such a thread is
  refused (`index.js:1834`).
- **The brief** (`store.js:513`, written to a file by `index.js:1577`) always says
  `Read the change with: git -C <worktree> diff <baseCommit>`.
- **The record** (`index.js:1650`) stores
  `thread.review = { at, turn, held, broken, unproven, missing, departures }`, with
  no commit.
- **The coordinator** sees `review owed` in its thread list (`index.js:940`). Its
  rules say: "done: call sensencajo_review_brief … You cannot resolve a thread
  that reported done until its review is recorded."
- **The file listing** `changedFiles(thread)` and the matcher `matchesAny(file,
  globs)` (0034 P1) already exist. So does the owner-only `'globs'` field type of
  the project edit route (`EDITABLE.checkFiles`).

## 4. Goals / Non-goals

**Goals**

- No review for a done report that changed nothing since the last review, or only
  files the owner listed.
- A later review that reads the delta first.

**Non-goals**

- **Weakening the first review.** It always reads the whole change.
- **Letting a model choose what is skipped.** Only the owner sets Skip review.

## 5. Design

### 5.1 The commit a review saw

1. **The brief tool records it.** When it writes the brief, it runs
   `git -C <worktree> rev-parse HEAD` and `git -C <worktree> status --porcelain`.
   A clean worktree stores `thread.briefHead = <HEAD>`. A dirty one, or a failing
   command, deletes `thread.briefHead`.
2. **The record keeps it.** `sensencajo_review_record` stores
   `thread.review.head = thread.briefHead` when set.

### 5.2 Skip review

Per project folder, the owner sets a list of globs. The fields and refusals are
the same as 0034's check files:

- **Where:** project Settings, Reviews group, one input per folder.
  - label: `Skip review: {dir}`
  - placeholder: `CHANGELOG.md, docs/**`
  - hint: `Files whose changes alone owe no new review once a thread has had one,
    as globs separated by commas.`
- **Stored as:** `project.reviewSkip[dir]`, an array of trimmed, non-empty globs.
- **Saved through:** the owner-only route as `changes.reviewSkip`, type
  `'globs'`.
- **Who can set it:** no tool a model can call sets, changes or supplies a glob.

### 5.3 When no review is owed

At a done report that would set `reviewOwed` (§3), sensencajo first checks two
things:
- `thread.review?.head` is set;
- `git -C <worktree> merge-base --is-ancestor <review.head> HEAD` succeeds.

When both hold, it lists the files changed since `review.head`: the working tree
against that commit, plus untracked files. This is `changedFiles` with
`review.head` as the base.

- **The list is empty,** or every file in it matches `reviewSkip[thread.dir]`
  (with `matchesAny`):
  - no review is owed and `reviewOwed` is not set;
  - `review.turn` moves to this turn, so the old review carries over;
  - the project counts `reviewsCarried`;
  - the report gains, before its usage line, one of:
    - `Review: none owed, nothing changed since the review of {sha7}.`
    - `Review: none owed, only {files} changed since the review of {sha7}, which Skip review lists.`
    
    `{files}` is at most 5 paths joined with `, `, then `and {n} more`.
- **Anything else,** or any git command failing: a review is owed, as today.

### 5.4 The delta brief

When a review is owed and `thread.review.head` is an ancestor of HEAD, the brief
adds these lines after its read line:

> `The last review saw {sha7} and found: {verdicts}.`
> `Read first what changed since: git -C {worktree} diff {head}. A criterion that
> review held and the delta does not touch may be answered 'held: unchanged since
> {sha7}'. Check every broken or unproven criterion again.`

`{verdicts}` is each criterion id with its verdict, for example
`A1 held, A2 broken, A3 unproven`. It comes from `thread.review`, which is
sensencajo's own record, not the thread's text.

### 5.5 The coordinator's rules

The rule
`done: call ${REVIEW_BRIEF_TOOL} for the thread and start the subagent it describes …`
gains at its start:

> `done, unless the report says Review: none owed:`

## 6. Tests

**`test/coordinator.test.js`**, with a real git repo:

1. **The head is recorded.** The brief on a clean worktree records `briefHead`,
   and the record copies it to `review.head`. A dirty worktree records none.
2. **Nothing changed.** A done report after a recorded review, with no new
   commit, owes no review. Its report carries the `nothing changed` line, resolve
   is allowed, and `reviewsCarried` is 1.
3. **Only skipped files changed.** A commit touching only `CHANGELOG.md`, with
   `reviewSkip` `CHANGELOG.md`, owes no review and carries the `only … changed`
   line.
4. **Other files changed.** A commit touching `src/a.js` owes a review. The brief
   carries the delta lines with the earlier verdicts.
5. **History rewritten.** After a rebase, so that `review.head` is not an
   ancestor, a review is owed and the brief has no delta lines.
6. **The route.** Skip review is saved through the owner-only route, a
   non-project folder is refused, and an empty value removes the list.

**`test/client.test.js`:** the field.

**`test/store.test.js`:** the brief with and without the earlier review.

## 7. Out of scope

- **Skipping a first review** on small changes. The first review is the one that
  reads the whole change.
- **Threads without a contract.** Their reviews count departures only (0030
  row 13), and they are rare on forze.
- **The reviewer model per round.** 0031 row 17 already lets the owner set it per
  project.

## 8. Risks

- **A skip glob hides a real change,** for example `**/*.md` when the docs are
  the product. The owner sets the globs, the field is empty by default, and the
  first review is never skipped. Accepted.
- **"held: unchanged" is wrong** when the delta changes behaviour through a file
  the criterion does not name. The reviewer reads the whole delta first, and
  broken and unproven criteria are always checked again. Accepted.
- **A dirty worktree at brief time** records no head, so the next review is a
  full one. Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Carried and delta reviews.** All of §5, rows 1–8.
