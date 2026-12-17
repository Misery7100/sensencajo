# Spec 0022 — Thread contract as data

- **Status:** ✅ Implemented — phases 1–4 built 2026-12-17 and checked live by the owner: the coordinator passes decisions, scope, spec and 1 to 30 numbered criteria as spawn fields, which sensencajo checks, writes after the task with the criteria last, keeps and carries through an escalation; each report counts the criteria its Verified line names; the coordinator reads task-type checklists with sensencajo_checklist; a done thread cannot be resolved until a fresh subagent's review, briefed from the stored contract, is recorded per criterion; a failed check sends back its failing lines and last lines, and each check run gets SENSENCAJO_BASE_COMMIT; each memory line names its source, and a memory rewrite accounts for every line it drops, logging each retired line with why; each project counts its threads, done reports, first-try passes, criteria named, reviews and escalations on its card, and a done report names the files a thread changed outside its scope.
- **Scope:** Turns 0021's thread contract from prose the coordinator is asked to write
  into fields sensencajo stores, renders and checks, and adds the zero-token boundaries
  the research ranked after the prompt text. P1: the spawn tool takes `criteria`,
  `decisions`, `scope` and `spec` as fields; sensencajo writes them after the task in a
  fixed order, keeps them on the thread record, and counts in each report which
  criteria the thread's `Verified:` line names. P2: a review brief that sensencajo
  prints from the stored contract, a tool that records the reviewer's reply, a
  review-owed flag that blocks resolving a done thread until its review is recorded,
  and a bounded failure packet in place of raw output tails. P3: the memory rewrite
  keeps or retires every old line, and every appended line names its source. P4:
  per-project counters, and a scope check of the files a thread changed. P1 also gives
  the coordinator task-type checklists through a tool, and P2 hands each owner check
  the thread's base commit and documents owner checks in the README. Touches
  `index.js`, `store.js`, `client.js`, `README.md` and their tests. Contract changes: new spawn
  parameters, two new coordinator tools, new parameters on the memory tools, a coordinator checklist tool, a
  `SENSENCAJO_BASE_COMMIT` variable in each check's environment, new
  thread and project fields in `store.json`, a new report attribute and two report
  lines. No new event types (0001 row 2), no new wakes (0002 row 2), no model text
  reaches a shell (0016 row 1).
- **Related:** 0021 (the contract as prose; row 16 now points here), 0016 (done gate;
  row 1 LOCKED), 0011 (memory rewrite, rows 9–10 and 14–15), 0003 row 4 (memory line
  format), 0002 rows 1–2 (LOCKED: hub and spoke, one wake per turn), 0001 rows 2 and 5
  (LOCKED: no new event types; the client factory), 0017 row 6 (close tool), research
  report `reports/Spec driven verification in sensencajo.md` §"Build order" P2.1–P2.4,
  §"Logs earn their keep" (failure packet), §"Project memory" (rewrite guard, sources).

---

## 1. Summary

The coordinator stops formatting the contract itself. It passes the goal and context
as `task`, and the decisions, the allowed files and the numbered criteria as fields;
sensencajo writes them into the thread's first message in one fixed order, criteria
last, and keeps them. Because sensencajo holds the contract, it can check it without
spending a token: each report says how many criteria the thread's `Verified:` line
names and which it leaves out; the review brief is printed from the stored contract,
so the reviewer gets the same criteria and never the thread's account; a done thread
cannot be resolved until its review is recorded; a failed check comes back as the
failing lines plus a short tail; a memory rewrite cannot drop a line silently; and the
project card shows first-try passes, broken criteria and escalations as they happen.

## 2. Motivation

0021 built the contract as prompt text. The research behind it ranks prose as the
weakest kind of rule: every advisory rule torve measured held at zero, while every
boundary held, and a sanctioned exit plus read-only tests did what "please do not
cheat" could not (report §"Fast workers need a short contract"). 0021 deferred the
boundaries to a replay; the replay was dropped (0021 row 15) because the bed could
not resolve the difference. Waiting instead for failures seen in real threads (0021
row 16 as first amended) does not work for these guards, because each exists to make
a failure visible that is otherwise silent:

- **Omitted criteria.** Small models fail many-constraint prompts mostly by leaving
  constraints out (IFScale). A `Verified:` line that skips A3 reads like one that
  covers it unless something counts.
- **A skipped review.** "Review every done report" is a sentence; nothing notices
  when the coordinator resolves a thread without one.
- **Silent memory loss.** One whole-file LLM rewrite shrank an 18,282-token playbook
  to 122 tokens and fell below the no-memory baseline (ACE). sensencajo archives the
  old file, so lost lines are recoverable but nobody is told they were lost.
- **Out-of-scope edits.** A thread that edits a file outside its task shows it only to
  someone who reads the whole diff.

Holding the contract as data also fixes its form: the ordering 0021 row 3 asks for
(criteria last), the `A1` numbering, and the cap on criteria stop depending on the
coordinator's discipline.

## 3. Current state

- `index.js::spawnTool` takes `{ dir, task, preset?, provider?, model?, effort?,
  escalates? }`; `task` is required, and its description is 0021 row 27's.
  `spawnThread` stores `{ projectId, dir, branch, worktree, baseCommit, task,
  createdAt, selection?, rung?, escalatedFrom? }` and sends `task` (after the
  handoff, for an escalation) as the thread's first message.
- `coordinatorProtocol`'s "A thread's task" (0021 rows 3, 4, 22) asks the coordinator
  to write goal, context, decisions, allowed files and criteria into the task text in
  that order. Its done line (0021 row 5) asks for one fresh read-only reviewer that
  never sees the thread's report.
- `store.js::reportText` builds `<thread-report session project turn reason status
  [check] dir branch>`, a `Task:` line, the summary, the check verdict and a usage
  line. Nothing reads the `Verified:` line.
- The done gate (`agent/turn-stopping`, 0016) steers a failed check back with the last
  2000 characters of stdout and of stderr (0016 row 5); the report carries the same
  (0016 row 6).
- `sensencajo_close_thread` resolves or archives a thread (0017 row 6); nothing stops
  resolving a thread whose done report was never reviewed.
- `rewriteMemory` archives the old file and writes the new text whole (0011 rows 9–10,
  14–15); its reply gives the character counts and names topics the index stopped
  naming. `sensencajo_memory_append` writes `- YYYY-MM-DD: <text>` (0003 row 4) with
  no source.
- Per-thread facts in `store.json`: `check { at, passed, exitCode }`, `state`,
  `escalatedTo`. No per-project counters exist.
- `index.js:1777` already runs `git -C <worktree> status --porcelain` through
  `execFile`, with fixed arguments, when a thread is closed.

## 4. Goals / Non-goals

**Goals**

- The contract a thread works to is stored, and every check below reads the stored
  copy, not the coordinator's or the thread's paraphrase.
- Each guard costs no model tokens: string matching, counting, one `git` call.
- Each guard reports; only two refuse: resolving an unreviewed done thread, and a
  memory rewrite that drops lines without retiring them.

**Non-goals**

- Judging whether a criterion's check is strong. Counting names under `Verified:`
  shows omission, not truth; the done gate and the reviewer judge truth.
- Running a criterion's check. Only the owner's check runs (0016 row 1); a criterion's
  `check` is text for the thread and the reviewer.
- Changing the owner's slash commands. `/sensencajo thread` spawns without a contract,
  and such threads get none of the contract checks.

## 5. Design

### 5.1 The contract on spawn (P1)

The spawn tool gains four parameters:

```
spec:      string  — the spec's absolute path, or a .telltale/ spec folder; the reviewer reads it.
decisions: [{ id: string, grade: 'LOCKED' | 'ASSUMED' | 'OPEN', text: string }]
scope:     [string] — globs from the repository root the thread may change, e.g. 'src/**'.
criteria:  [{ id: string, text: string, check: string }], 1 to 30 items.
```

`criteria` is required unless `escalates` is set; with `escalates` and no criteria,
the new thread takes the failed thread's stored contract whole, and any field given
replaces that field. Ids are non-empty, contain no whitespace, and are unique within
their list; `text` and `check` are non-empty. Refusals, checked before any session
exists: `criteria must list 1 to 30 items`, `criteria id <id> is used twice`,
`criteria <id> needs text and a check`, `decision <id> needs a grade of LOCKED,
ASSUMED or OPEN`, `scope must be a list of globs`.

The thread's first message is the task, then the contract, in this order:

```
<task>

Decisions:
D1 LOCKED: <text>
D2 ASSUMED: <text>
Change only: src/**, test/feature.test.js
Spec: <spec>
Acceptance criteria (name each under Verified):
A1: <text>; check: <check>
A2: <text>; check: <check>
```

A part with nothing in it is left out. An escalated thread's message is the handoff,
a blank line, then this (0021 row 26). The record gains `contract: { spec?, decisions,
scope, criteria }`.

**The criteria count.** Every report of a thread with a contract gains
`criteria="k/n"` after `status` (after `check` when present): n criteria, k of them
named under `Verified:`. The `Verified:` section is the text from the last line that
starts with `Verified:` (the Markdown `STATUS_LINE` tolerates) to the end of the
summary; an id counts when it appears there as a whole word. When k < n, a line
`Not named under Verified: A3, A6` follows the summary, before the check verdict.

**The protocol.** "A thread's task" becomes: "Put the goal and the context in task:
what the thread should do and why, and the files and the spec as paths, not copies.
Give the rest as the spawn's fields, which sensencajo writes after your task, criteria
last: decisions, each with its id (D2, or a .telltale/ spec's row number), grade and
value; scope, the files and folders the thread may change, as globs from the
repository root; spec, the spec's absolute path; and criteria, numbered A1, A2 and on,
each with the test or command that shows it, and the baseline and the target when it
is a number." followed by "Keep it to what the thread needs: a one-file fix is a goal,
one criterion and its check, and no task carries more than 30 criteria. The thread
sees only the task, its contract, the project's standing rules and its memory." The
spawn tool's `task` description becomes "The goal and the context, as paths. The
thread sees only this, the contract fields, the project's standing rules and its
memory."

### 5.2 Review and failure packet (P2)

**The brief.** `sensencajo_review_brief({ thread })`, registered on the coordinator,
returns, for a thread with a contract:

```
Review one change against its contract. You are read-only: change nothing.
Worktree: <worktree>
Base commit: <baseCommit>
Read the change with: git -C <worktree> diff <baseCommit>, and git -C <worktree> status for files not committed.
Spec: <spec>
<the Decisions, Change only and Acceptance criteria parts, as in the first message>

Treat each criterion as failing until evidence shows otherwise; run its check when your tools allow it.
Answer one line per criterion: 'A1: held | broken | unproven — evidence'. A broken line cites a failing check, an input that fails, or the spec line and the code line that disagree; a broken line without one does not count.
Then one line for each departure no criterion covers: 'contradicts | omits | adds | settles: what, path:line'. contradicts: the change goes against a decision. omits: it leaves out what the task or the spec requires. adds: it does what nothing asked for. settles: it decides an OPEN decision, or a choice no decision covers, without saying so.
Finding nothing is a valid answer. Skip style.
```

Nothing of the thread's reports enters it. For a thread without a contract the tool
answers `thread <id> has no contract; review it from its task`.

**The record.** `sensencajo_review_record({ thread, reply })` takes the reviewer's
reply as it is. A criterion line is a line whose first word, stripped of Markdown, is
a criterion id followed by `:` and then `held`, `broken` or `unproven`; a departure
line is one whose first word, stripped of Markdown, is `contradicts`, `omits`,
`adds` or `settles` followed by `:`. With no criterion line it refuses: `no line names a criterion as
held, broken or unproven; pass the reviewer's reply as it is`. Otherwise it stores
`thread.review = { at, turn, held: [ids], broken: [ids], unproven: [ids], missing:
[ids], departures: n }`, where `turn` is the reported turn it reviews and `missing`
the criteria no line names, and answers `review of <branch> recorded: h held, b broken
(A2), u unproven, d departures; not named: A4`.

**Review owed.** When a done report is delivered for a thread with a contract and its
check passed or did not run, the thread owes a review of that turn until a record
with that turn or a later one exists. `sensencajo_close_thread` with `resolve` refuses
a thread that owes one: `thread <id> owes a review of its done report (turn N): give
sensencajo_review_brief's text to a fresh read-only subagent and record its reply with
sensencajo_review_record; archive discards the work without one`. `archive` is not
refused, and the owner's own close actions are not either. The thread card shows a
chip `review owed`, or after a record `reviewed: b broken` (`reviewed: all held` when
b is 0).

The done line under Reports becomes: "done: call sensencajo_review_brief for the
thread and give its text, as it is, to one fresh read-only subagent on your own model,
never the thread's; then pass the subagent's reply to sensencajo_review_record. You
cannot resolve a thread that reported done until its review is recorded."

**The failure packet.** A failed check's output, in the steer (0016 row 5) and in the
report (0016 row 6), becomes at most 2000 characters, built from stdout then stderr:
first `Failing lines:`, each line matching
`/\b(not ok|fail(ed|ure|s)?|error|assert\w*|expected|actual|received)\b|[✗✖×]/i` with
the line before it and the two after it, in order, without repeats, at most 40 lines
of at most 200 characters each; then `Last lines:` and the last 15 lines of the
stream. When no line matches, the packet is the last 2000 characters as before. The
whole is cut to 2000 characters, the failing lines giving way first.

### 5.3 Memory guard and sources (P3)

**Sources.** `sensencajo_memory_append` gains a required `source`: "Where the fact
comes from: owner, a spec row (0021#16), a thread's branch, or a commit." The line
becomes `- YYYY-MM-DD: <text> (source: <source>)`. Its description gains: "Keep only
what neither a spec nor the code holds: the owner's preferences, facts that span
repositories, approaches tried and rejected, and lessons a passing check proved."
The slash command `/sensencajo memory append` is unchanged and writes no source.

**The rewrite guard.** `sensencajo_memory_rewrite` gains `retired: [{ line, why }]`.
Before it archives, every non-blank line of the current file, trimmed, must either
appear as a trimmed line of the new text or equal the `line` of a `retired` entry;
`why` says what it merged into or why it no longer holds. Otherwise it refuses, after
the checks of 0011 row 14: `memory rewrite refused: n lines of the current file are
neither kept nor retired:` followed by the first 10 of them and `Keep each one as it
is, or list it under retired with why.` A `retired` entry that matches no line is
ignored. The retired lines are appended to `<memory folder>/archive/retired.md` as
`- YYYY-MM-DD: <line> — <why>`, and the reply gains `; r lines retired, logged in
<path>`.

### 5.4 Counters and scope (P4)

**Counters.** Each project gains `stats`, integers that only grow, saved with the
event that changes them:

| Counter | Grows when |
|---|---|
| `threads` | a thread is spawned, by any route |
| `doneReports` | a done report is delivered |
| `firstTryPasses` | a done report's check passed on its turn's first run |
| `checkRetries` | the gate sends a failed check back |
| `blocked`, `questions` | a report with that status is delivered |
| `criteriaNamed`, `criteriaTotal` | a done report of a thread with a contract: k and n |
| `reviews`, `broken`, `unproven`, `departures` | a review is recorded: 1, and its counts |
| `escalations` | a thread is spawned with `escalates` |
| `memoryRewrites`, `linesRetired` | a memory rewrite succeeds: 1, and its retired count |

The project card shows one line under its threads: `12 threads · 8 of 10 done passed
first try · criteria named 41/45 · 7 reviews: 2 broken · 1 escalation`, leaving out
parts that are 0.

**Scope.** When a done report is delivered for a thread whose contract has `scope`,
sensencajo lists the files changed since `baseCommit` (row 18 settles how; row 19
says what is reported) and matches
each with `path.matchesGlob` against the globs. Files outside go into the report as
`scope="n outside"` after `criteria`, and a line `Changed outside scope: a, b` after
the not-named line. Nothing is refused: an out-of-scope edit may be a Deviation the
coordinator accepts.

### 5.5 Task-type checklists and protected files (P1)

`sensencajo_checklist({ type })`, registered on the coordinator only, with `type` one of
`bug`, `feature`, `refactor`, `migration`, `performance`, `security`, returns that
type's section below, title and numbered items, verbatim. Its description: "The
checklist to read before you write the criteria for one kind of task. Read only the
kind at hand; its words are for you, not for the thread's task." The lists come from
`research_notes/Coordinator checklists and fitness checks/notes.md` §2 and §5.2, where
each item is marked measured or unmeasured; the refactor list carries ANF's audit
questions (item 6), which stay out of thread tasks.

```
# Before you write criteria

## Bug fix
1. Reproduce it first: a test or command that fails at the base commit for the reported reason is A1. If nobody can reproduce it, the task is a diagnosis for a subagent or the owner, not a fix.
2. When the report leaves the expected behaviour open, settle it with the owner before dispatch.
3. Put the failing output (trace, error, wrong value) in the task verbatim, with the paths you suspect.
4. Find every caller of the code the fix will touch, and say whether the fix belongs in the shared code or in one caller.
5. Name the existing tests that guard the path, by command; they must pass unchanged.

## New feature
1. State the behaviour as examples, input and expected result or a user-visible scenario, each a criterion with its test.
2. Name what must keep working, and list under Out of scope the extras a thread may be tempted to add.
3. Find what already exists to reuse (a helper, a pattern, a similar endpoint) and name it by path; a second mechanism for the same job is a deviation.
4. Settle public names and persisted formats (routes, columns, config keys, flags) as LOCKED.
5. If it touches untrusted input, auth, file paths, SQL or shell, add a criterion whose test feeds a hostile input and expects a rejection.

## Refactor or architecture change
1. Get the owner's target property (what should become easier, which dependency rule or boundary) and the allowed exceptions; without one, a smell may be a deliberate trade-off.
2. The main criterion is unchanged behaviour: the existing suite passes before and after without edits. If the touched code is thinly tested, characterization tests come first, as their own task.
3. Name the move and its scope (extract X from Y, move Z to W, invert A's dependency on B), never "clean up".
4. One structural move per thread, in commits that each keep the tests passing.
5. Give structural targets as numbers measured at the base commit with a named command (cycles, fan-out of the named module, layering violations); the target is "no new" unless removing them is the goal. Pair each number with the property it serves.
6. For an audit, ask of the area: is anything unjustified, missing, duplicated, overloaded, needlessly split, misplaced, over-coupled, pointing the wrong way, solved two ways, left implicit, leaking across a boundary, self-contradictory, the wrong tool, or degraded? Tie each finding to the target property it breaks; no property, no finding. Keep these words out of thread tasks.

## Migration (schema, API, dependency upgrade)
1. Decide rollback before dispatch, and whether old and new must run side by side (expand, migrate, contract). Threads write migrations; the owner runs them.
2. Find the consumers (callers of the API, readers of the table, importers of the package) and name what must keep working.
3. Add a criterion: no test deleted, skipped or excluded, and line coverage drops by at most a few points from the base commit.
4. For a dependency upgrade, give the thread the breaking changes that touch our usages as a short list (symbol, old to new), not the raw changelog.
5. Criteria go beyond the build: the test suite and one runtime smoke check (start it, one request or one import).
6. Pin the target version as LOCKED; other upgrades and downgrades are out of scope.
7. For a data migration: counts or checksums before and after on representative data, and the down migration exercised in a test.

## Performance
1. Measure a baseline first: a benchmark command and workload that reproduce the complaint, run several times at the base commit on the same machine; record median and spread, and state the target relative to them.
2. Profile before choosing the fix, and name the hot path from the profile in the task.
3. Guard correctness: the existing suite, plus an old-against-new equivalence test on the same inputs when logic is rewritten.
4. The criterion is a relative threshold with a noise margin over repeated, interleaved runs, never one run.
5. Say which costs may rise (memory, start-up time, readability) and which may not.
6. Rule out wins that only hold for the benchmark: caching that changes results, or skipping work for its input.

## Security fix
1. Get a proof-of-concept test first: an input that triggers the flaw at the base commit and is rejected after.
2. Search for variants (every site with the same sink or unchecked input); fix them all, or list the rest under Out of scope with the reason.
3. Guard legitimate use: the existing suite, plus legitimate inputs near the boundary still accepted.
4. Decide where the fix sits, at the input boundary or at the sink, as a decision.
5. State each security property as a test or a scanner rule, never as a reminder in prose.
```

`coordinatorProtocol`'s "A thread's task" gains two lines after the "Keep it to what
the thread needs" line: "For a bug fix, a new feature, a refactor or architecture
change, a migration, performance work or a security fix, read that kind's list with
sensencajo_checklist before you write its criteria." and "The project's check command
and its configuration and baseline files are the owner's: never list them in a
thread's scope, and send back as rework any change a thread makes to them."

### 5.6 The base commit for owner checks, and the README (P2)

Each gate run passes `env: { SENSENCAJO_BASE_COMMIT: <thread.baseCommit> }` to the
shell's `resolve` (DSH's `ShellExecRequest.env`, merged after its credential scrub).
The value is the commit the worktree was made from, never model text (0016 row 1). An
owner's check can then fail when a thread changed what it must not:

```
git diff --quiet "$SENSENCAJO_BASE_COMMIT" -- tests/acceptance .dependency-cruiser.cjs .dependency-cruiser-known-violations.json && npx depcruise src --config .dependency-cruiser.cjs --ignore-known && npx vitest run
```

The README gains a `## Checks` section for owners: when the gate runs and what it sends
back; `SENSENCAJO_BASE_COMMIT`; that a new worktree has no installed dependencies, so
the command installs them first or calls tools installed outside the worktree
(`npm ci --prefer-offline --no-audit --fund=false && …`, `uv sync --frozen -q && …`);
the protected-files guard above, with ratchet files kept out of files threads edit
(import-linter in `.importlinter`, not `pyproject.toml`); the fitness commands with
their ratchets (`depcruise --ignore-known` after one `--baseline` run; `lint-imports`;
`diff-cover coverage.xml --compare-branch="$SENSENCAJO_BASE_COMMIT" --fail-under=80`;
optionally `jscpd src --threshold <today's percentage>`); that madge, pydeps and
ESLint's `import-x/no-cycle` are not suggested (no baseline mode, always exit 0, and
missed cycles, in that order); and that a project gating on telltale names its
binary by absolute path, `~/.dsh/profiles/web/node_modules/@morzecrew/telltale/plugin/bin/telltale`,
because DSH's PATH has it only while telltale's DSH plugin is loaded.

## 6. Tests

- P1: spawn validation (each refusal), the rendered first message for full and empty
  contracts, inheritance on escalation, `criteria="k/n"` and the not-named line for
  whole-word matches (A1 does not match A10), a report with no `Verified:` line.
- P2: the brief's text for a stored contract, the record's parsing (Markdown bullets,
  bold ids, departures, no criterion line), resolve refused and archive allowed while
  owed, owed cleared by a record of the same or a later turn, owed again after a later
  done; the packet for node:test, pytest and jest-shaped output and for output that
  matches nothing.
- P3: append with and without source, the guard for kept, retired, dropped and
  merged lines, `retired.md` lines, the reply.
- P4: each counter's trigger, the card line, scope matching with nested globs.
- Each phase ends with a live check given as a scratch prompt for a test project.

## 7. Out of scope

- **Running criteria checks.** Only owner-set checks run (0016 row 1 LOCKED). A
  per-criterion check run would need the owner to set each command.
- **Refusing a done report that leaves criteria unnamed.** The count shows it; refusing
  would add a second gate beside the owner's check, on text the model writes.
- **Grading checks for strength** (mutation, red-at-base). Costly per thread; the owner
  can put it in the check command.
- **A second reviewer from another model family.** Worth it for large diffs only; no
  trigger yet.
- **Keyed memory supersession.** The guard catches loss; supersession waits for stale
  lines seen misleading threads.
- **"End with the report block on every stop" in the thread protocol.** A forced
  extra step after a check or a telltale hook can end without a `Status:` line, and its
  report then reads `status="unknown"`. The owner chose not to add the line
  (2026-12-17); the unknown status already shows the coordinator.
- **Running each criterion's check at the base commit before dispatch.** It catches
  criteria that cannot fail, at a check run per dispatch. The owner chose not to add
  it (2026-12-17); the bug-fix, performance and security checklists ask for it where
  it matters.
- **Installing dependencies in a new worktree.** The owner's check command does it
  (§5.6); an owner-set setup command would be a second kind of command beside
  `project.checks` and would need its own decision under 0016 row 1.

## 8. Risks

- **Nested parameters on the spawn tool.** Some models fill arrays of objects badly.
  Mitigation: each refusal names the field and the fix, and is raised before any
  session exists.
- **Ritual criteria.** A required field invites `A1: works; check: review`. The
  reviewer's unproven lines and the counters show it; the protocol's numbering rules
  stay.
- **The resolve refusal costs a review per done report**, rework rounds included.
  Accepted: that is 0021's rule, now kept. `archive` and the owner's actions remain.
- **Retiring lines costs coordinator output** on a large consolidation, about 20
  tokens a line. Accepted: it is the record of what was dropped.
- **The failure packet's pattern misses a framework's failure lines.** The last 15
  lines are always kept, and output that matches nothing keeps today's tail.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Contract on spawn.** §5.1 and §5.5, rows 1–5 and 20–22. About 3.5 hours.
- **P2 — Review, failure packet and owner checks.** §5.2 and §5.6, rows 6–11 and
  23–24. About 3.5 hours.
- **P3 — Memory guard and sources.** §5.3, rows 12–15. About 2 hours.
- **P4 — Counters and scope.** §5.4, rows 16–19. About 2 hours; row 18 is OPEN and
  touches how 0016 row 1 (LOCKED) is read, so the owner grades it before P4 starts.
