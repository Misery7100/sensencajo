# Spec 0021 — Thread contracts and fresh review

- **Status:** ✅ Implemented — phases 1 and 3 built 2026-12-17 and checked live by the owner: threads get graded contracts with numbered, check-backed criteria and decide instead of asking, blocking only on a LOCKED conflict or a contradicting test; a done thread is reviewed per criterion by a fresh subagent that never sees its report; the coordinator writes its own specs in a fixed shape, so none of this needs telltale. The bed replay (P2) was dropped (row 15); the unscheduled code waits on failures seen in real threads (row 16).
- **Scope:** What the coordinator hands a thread and how it judges what comes back,
  written for cheap fast workers. P1 rewrites prompt text only: the coordinator's task
  brief gains numbered acceptance criteria that each name their check, graded decisions
  with their values written out and an allowed scope; the coordinator refuses to start a
  writer while three or more decisions are unsettled; its done review becomes one fresh
  subagent that never sees the thread's report and answers per criterion; the thread's
  "stop and ask rather than guess" becomes telltale's grade table with `Status: blocked`
  as the sanctioned exit; the report's `Deviations:` and `Verified:` lines become
  per-choice and per-criterion. P3 gives sensencajo its own spec format, so none of
  this needs telltale installed. P2 replays bed tasks on flash threads to measure P1
  against today's protocol, and its result decides whether the code in §10's unscheduled
  phase is built. Touches `index.js` (`coordinatorProtocol`, `threadProtocol`) and
  `test/coordinator.test.js`. No contract changes: no tool parameter, store field, route,
  event type or report attribute. Not covered: criteria as a spawn parameter, a
  review-owed flag, a scope check, the memory rewrite guard, writing telltale specs from
  threads, format importers.
- **Related:** 0015 (coordinator protocol, rows 2 and 4), 0016 (done gate; row 1 LOCKED:
  only owner-set checks run), 0002 rows 1–2 (LOCKED: hub and spoke, one wake per turn),
  0020 (effort and escalation), research report
  `reports/Spec driven verification in sensencajo.md` §"Build order" P1.1–P1.5, the
  owner's bed `../../Morze/measure-set/bed/PROTOCOL.md`.

---

## 1. Summary

A thread's task becomes a contract a cheap model can be held to: goal and context
first, graded decisions with values, the files it may change, and numbered criteria
last, each naming the check that shows it. The thread decides and reports instead of
stopping to ask, halts only on a LOCKED conflict or a contradicting test, and reports
per criterion. The coordinator reviews a done thread through one fresh subagent that
reads the spec and the diff, never the thread's account. A replay on the owner's bed
then measures whether this beats today's protocol before any code is written for it.

## 2. Motivation

- Fast models drop constraints rather than bend them, and almost never ask. Haiku 3.5
  and Qwen 3 Coder missed 97–100% of underspecified tasks under a neutral prompt
  (Ambig-SWE), so today's "stop and ask rather than guess" ([index.js](../../../index.js)
  `threadProtocol`) yields silent guesses on DeepSeek flash threads.
- A sanctioned exit cut cheating on contradictory tests from 54% to 9% (ImpossibleBench).
- Completeness predicts success: complete specs merged 89.3% against 60% for weak ones;
  spec bulk drifted about 12% against 2–5% for lean ones.
- The builder's narrative biases reviewers (32 of 33 vulnerable changes passed with
  injected PR text), and a stronger reviewer lifts a weaker builder (71.6% to 89.7%)
  while the reverse lowers it. Today's done review is one clause: "a fresh read-only
  reviewer subagent told to skip style", with nothing about what it may see.
- The owner's own replay: telltale's single fresh review cut unrecorded departures from
  26% to 6% at 1.6× cost; advisory prompt rules measured at zero while boundary
  mechanisms held. That is why P1 stays small and P2 measures it.

Sources and setups are in the research report; none was measured on DeepSeek flash or
DSH.

## 3. Current state

- `index.js::coordinatorProtocol` (0015 row 2, amended by 0016 row 8, 0019 row 9, 0020
  row 11) says, under "Before writers start": write `specs/<slug>.md` with goal,
  acceptance criteria, graded decisions and out of scope, and wait for the owner. Under
  "A thread's task": "goal; context (files, and the spec's absolute path); constraints;
  definition of done, naming the command that must pass; when to stop and ask". Under
  "Reports", done: "check the change against the spec with a fresh read-only reviewer
  subagent told to skip style. Send rework to the same thread with
  sensencajo_message_thread, at most two rounds, then ask the owner."
- `index.js::threadProtocol` says "Stay inside the task. If it turns out wrong, unclear
  or bigger than it says, stop and ask rather than guess." and ends with the five lines
  of 0015 row 4; `Deviations: where you departed from the task, or none`,
  `Verified: the command you ran and its result, or not run`.
- `store.js::reportStatus` parses only the last `Status:` line; the other four lines are
  free text. The done gate (0016) re-runs the owner's check and stamps `check=`.
- The coordinator's subagents come from DSH's `subagent` tool. Without a recorded host
  route policy, "discovery and explicit selection permit only the current parent route"
  (DSH `docs/tool-catalog.md`, `@deepseek-ai/dsh-tool-subagent`), so a reviewer the
  coordinator spawns runs on the coordinator's own model unless the owner allows others.
- Every repository sensencajo is built in keeps telltale specs in `.telltale/`; the
  coordinator does not read them unless told.
- `test/coordinator.test.js` matches the protocol texts by regex (the five report lines,
  `specs/<slug>.md`, `sensencajo_message_thread, at most two rounds`, and others).

## 4. Goals / Non-goals

**Goals**

- A task brief a flash model can be checked against item by item.
- Decide-and-report as the thread's default, with one sanctioned exit.
- A done review whose context excludes the builder's account and whose objections need
  evidence.
- A measured answer, on the owner's bed and flash threads, before any code.

**Non-goals**

- An effort floor: the owner's Settings default effort (0020 P4) already sets it, and
  effort names differ per provider.
- Owner-set checks beyond the done gate: the owner already sets one command per folder
  (0016 row 9); §5.3 only suggests what to put in it.
- A different reviewer model: the coordinator is the stronger model by design; routing
  the reviewer elsewhere needs a host policy the owner sets, not code.

## 5. Design

### 5.1 The coordinator's protocol (P1)

Three passages change; every other line stays as built. "Before writers start" becomes:

```
Before writers start
- For anything bigger than a one-thread fix, settle a spec first. When a repository keeps specs in .telltale/ and one covers the work, use it and cite its row numbers; otherwise write specs/<slug>.md in your working folder: the goal, numbered acceptance criteria, each decision graded LOCKED, ASSUMED or OPEN with its value written out, and what is out of scope. Show it to the owner and wait until they settle it.
- Start no writer while three or more decisions the work depends on are unsettled: settle them with the owner first.
```

"A thread's task" becomes:

```
A thread's task
- Write it in this order: the goal; context as paths (the files, and the spec's absolute path and row numbers), not copies; the decisions the thread needs, each graded LOCKED, ASSUMED or OPEN with its value written out; the files and folders it may change; and last the acceptance criteria, numbered A1, A2 and on, each naming the test or command that shows it, with the baseline and the target when it is a number.
- Keep it to what the thread needs: a one-file fix is a goal, one criterion and its check, and no task carries more than a few dozen criteria. The thread sees only this text, the project's standing rules and its memory.
```

Under "Reports", the done line becomes the first two lines below, and the third follows
it:

```
- done: review the change with one fresh read-only subagent on your own model, never the thread's. Give it the spec's path, the task's criteria and decisions, the worktree path and the base commit, and nothing of the thread's report. Ask it to treat each criterion as failing until evidence shows otherwise and to answer one line per criterion: held, broken or unproven. A broken line cites a failing check, an input that fails, or the spec line and the code line that disagree; a broken line without one does not count. Finding nothing is a valid answer; it skips style.
- Send broken lines back to the same thread as rework with sensencajo_message_thread, at most two rounds, then ask the owner. Check unproven lines yourself, and name any still unproven to the owner when you report the work.
- Each line under a report's Deviations is a choice the thread made for you: accept it, send it back as rework, or ask the owner when it changes a LOCKED decision or the spec.
```

### 5.2 The thread's protocol (P1)

The "Stay inside the task" line is replaced by the first four lines below, and the
Deviations and Verified lines of the report change; the opening line, the subagent,
commit and working lines and the order of the five report lines stay:

```
- Stay inside the task: change only the files and folders it allows.
- The task grades its decisions. LOCKED: never depart from it; if the code or a test contradicts it, stop with Status: blocked and say what contradicts it. ASSUMED: depart when building shows it wrong, and report it. OPEN, or a choice the task does not cover: decide, carry on, and report the choice and what you passed over.
- Never edit or delete a test to make it pass. A test that contradicts the task is a blocker: stop with Status: blocked.
- Ask, with Status: question, only before a choice the task does not cover that is hard to undo: a persisted format, a public name, a migration. Otherwise decide.
...
Deviations: each departure or choice, as what you did, path:line, and why, or none
...
Verified: each criterion (A1, A2 and on) with the command you ran and its result, or not run; a check that only parses the code, or that failed to start, does not count
- Report done only when every criterion's check passed; otherwise say under Verified which did not.
```

The last line goes after the "Use working" line. `store.js::reportStatus` is unchanged:
it still reads the last `Status:` line.

### 5.3 Owner checks (P1, no code)

Suggestions for the owner's done-gate command (0016 row 1: the owner sets it; sensencajo
runs nothing else). Each line is a shell command the owner may chain with `&&`:

- the test suite, with criterion IDs in test names where a spec has them;
- `telltale check --base auto` in a repository with `.telltale/`, if DSH's shell sees
  `telltale` on its PATH (unverified; the P1 live check tries it);
- protected acceptance tests: `git diff --quiet "$(git merge-base HEAD main)" -- <path>`,
  which fails when a thread changed them.

### 5.4 The replay (P2)

The owner's bed (`../../Morze/measure-set/bed`, 17 features with hidden checks built
under its PROTOCOL.md) supplies the tasks. Two arms, both with a coordinator on the
owner's coordinator model and threads on DeepSeek V4.1 Flash: the protocol before P1
(its commit) and after it. Each task runs from its bed base with sealed sessions; no arm
sees the hidden checks. Recorded per run: hidden-check pass, unrecorded departures (a
blind reviewer plus a matcher, as in the owner's G3 replay), cost per passing task with
its cache-hit share, rework rounds, blocked and question reports, and early stops; the
reviewer's broken lines are scored for recall on seeded faults and for false blocks on
clean changes, separately. The adoption rule is fixed before the first run (row 16).
The phase ships a measurement note in this spec's log, not code.

### 5.5 sensencajo's own spec format (P3)

The owner's call after P1: sensencajo must not rely on telltale being installed. P1 names
grades but never defines them for the coordinator, and leaves `specs/<slug>.md` without a
shape, so a coordinator in a repository without `.telltale/` invents both. P3 puts
telltale's contract shape (numbered criteria, graded decisions with stated values, a log
of what threads chose) into the coordinator's protocol as plain Markdown it writes in its
own folder. No code reads the file; the model is its reader, and the research found
content, not format, moves readers. A repository's `.telltale/` spec stays usable when
one covers the work (row 1).

"Before writers start" points at the new section, which follows it:

```
- For anything bigger than a one-thread fix, settle a spec first. When a repository keeps specs in .telltale/ and one covers the work, use it and cite its row numbers; otherwise write specs/<slug>.md in your working folder in the shape under A spec. Show it to the owner and wait until they settle it.
...
A spec
- specs/<slug>.md holds, in this order: a '# <title>' line; 'Status: draft', which becomes 'Status: settled' once the owner settles it; '## Goal', a few sentences; '## Criteria', one line each as 'A1: <what must hold>; check: <test or command>', with the baseline and the target when it is a number; '## Decisions', one line each as 'D1 ASSUMED: <the value itself, not where to find it>'; '## Out of scope', each item with its reason; '## Log', dated lines you add as threads report.
- Grade a decision by what a thread does when building contradicts it. LOCKED: the thread stops with Status: blocked, and only the owner changes it; use it for what is costly to reopen or reaches beyond the task. ASSUMED: the thread departs and reports why; most decisions are ASSUMED. OPEN: left for the thread to decide and report.
- Never renumber or delete a criterion or a decision: a changed one gets the next number and names the one it replaces.
```

The brief cites decisions by their spec line; in "A thread's task", the decisions clause
reads "the decisions the thread needs, each as its spec line (D2 ASSUMED: <value>);".
The Deviations line under Reports becomes:

```
- Each line under a report's Deviations is a choice the thread made for you: accept it, send it back as rework, or ask the owner when it changes a LOCKED decision or the goal. Add each one you accept to the spec's ## Log, dated, with the thread's branch; when it changes a decision, also add the decision that replaces it.
```

The thread's report line becomes
`Deviations: each departure or choice, as what you did, the decision or criterion it touches (D2, A1) if any, path:line, and why, or none`.

## 6. Tests

- P1: `test/coordinator.test.js` matches each new passage of §5.1 and §5.2 by regex,
  keeps the five-line report regex, and asserts the texts no longer contain
  `stop and ask rather than guess`, `when to stop and ask` or
  `fresh read-only reviewer subagent told to skip style`. `store.test.js` already covers
  `reportStatus` on a block whose other lines change.
- Prompt effects are not unit-testable; P2 measures them.

Live check (P1): in a scratch project whose repository has a failing test that
contradicts a scratch task, ask the coordinator for the change; check its brief to the
thread lists A-numbered criteria last, the thread ends `Status: blocked` naming the test
rather than editing it, and a second scratch task with a clean test ends `done` with
`Verified:` per criterion and a review answered per criterion.

## 7. Out of scope

- **Criteria as a spawn parameter, an envelope count `criteria="k/n"`, a review-owed
  flag, a scope check from `git diff --name-only`.** Each is code whose value P2 must show
  first; the scope check also needs the owner's ruling on whether 0016 row 1 covers
  sensencajo's own fixed git calls.
- **The memory rewrite guard** (every old line kept, retired or merged): it belongs to
  0011's rewrite tool and gets its own spec.
- **Threads writing telltale specs, and importers from GRACE, Spec Kit or AGENTS.md.**
  The model reads those formats as they are; an importer is worth building only when a
  repository with a foreign spec system arrives, and then one way, proposing rows for the
  owner to grade.
- **ANF's anomaly and mechanism codes in thread prompts.** They carry no value a worker
  needs and spend its constraint budget; the coordinator may use them privately.

## 8. Risks

- **Over-halting.** A grade table can make a thread block on everything it reads as
  LOCKED. P2 counts blocked reports per arm.
- **Longer briefs cost more per spawn.** The brief is per-task text after the cached
  system prompt; P2 reports cost per passing task, cache share included.
- **The reviewer shares the coordinator's blind spots.** One model reviews what it
  specified. Accepted for P1; a second reviewer on another family is a later option for
  large diffs.
- **Unverified assumptions.** No number behind §2 came from DeepSeek flash or DSH; P2
  exists for that.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The contract.** §5.1–5.3, rows 1–14. About 1 hour. Live check in §6.
- **P3 — sensencajo's own spec format.** §5.5, rows 18–24. About 30 minutes. Built
  before P2, so the replay measures it. Live check: the P1 live check in a project with no
  `.telltale/`, where the coordinator's `specs/<slug>.md` has the §5.5 shape.
- **P2 — The replay.** §5.4, rows 15–17. About a day of runs on the bed, plus model cost.
  Waits on P1.
- **Unscheduled — Code for the contract.** Criteria on spawn with a `criteria="k/n"`
  count of locatable evidence, a review-owed flag, a scope check. Built only if P2 meets
  row 16's rule; its rows are written from P2's note.
