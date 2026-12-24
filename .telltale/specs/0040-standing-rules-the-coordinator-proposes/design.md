# Spec 0040 — Standing rules the coordinator proposes

- **Status:** ✅ Implemented — phase 1 built 2026-12-21: the coordinator proposes a standing rule when two or more threads' reports show the same trap; it waits in a Proposed rules card on the project page and as a signal on the dashboard row, and only the owner's Add to rules writes it into rules.md, while Dismiss drops it for good; the rollover handoff lists rules worth proposing. Seen live on forze: 8 rules proposed, 6 of them added by the owner.
- **Scope:** Threads keep rediscovering the same setup steps and traps. The
  coordinator learns them, but into its own memory, which threads see only as a
  one-line index. Standing rules reach every session, but only the owner writes
  them. This spec lets the coordinator **propose** a standing rule, with the
  threads that support it, and lets the owner add or dismiss it in one click:
  - **A coordinator tool** `sensencajo_propose_rule` stores a proposal.
  - **The coordinator's rules** say when to propose: the same step, trap or fix
    in the reports of two or more threads, and at rollover.
  - **The project page** shows each proposal with Add to rules and Dismiss.
  - **Only the owner's Add** writes a proposal into rules.md.

  It touches:
  - `index.js`: the tool, the coordinator's rules, the rollover handoff prompt,
    an owner-only route, the state route, stats.
  - `client.js`: a Proposed rules card on the project page.
  - `store.js`: the proposal text normalizer.
  - tests.

  Contract changes:
  - Projects gain `ruleProposals` and `ruleDismissed`.
  - Stats gain `rulesProposed`, `rulesAdded`, `rulesDismissed`.
  - A new route `POST /sensencajo/rule`.

  Not covered:
  - A separate retrospective model run over past sessions (§7).
  - Rules proposed by threads or reviewers.
- **Related:**
  - 0011 rows 5, 7, 11, 12 (rules.md, its injection, no sensencajo tool writes
    it).
  - 0016 row 1, 0034 row 1, 0037 row 2 (owner-only settings, the same pattern).
  - 0027 (rollover and its handoff).
  - 0028 row 13 (what a row may show).
  - forze memory topic `local-test-env` (the evidence in §2).

---

## 1. Summary

When the coordinator sees the same setup step, trap or fix in the reports of
two or more threads, it calls `sensencajo_propose_rule` with the rule, the
threads and what happened. The project page shows a **Proposed rules** card;
**Add to rules** appends the text to the project's standing rules, and
**Dismiss** drops it for good. Nothing a model calls writes the rules itself.

## 2. Motivation

From forze's sessions of 2026-12-20 and 2026-12-21 and its coordinator memory:

- **The same environment, rediscovered.** Local tests on this host need every
  proxy variable unset, `TMPDIR` and `COVERAGE_FILE` on `/dev/shm`, and
  `PYTHONPATH` set; a fresh worktree also lacks the gitignored
  `src/forze/_version.py`. The coordinator recorded this in a memory topic
  (`local-test-env.md`) after several threads hit it.
- **Threads never saw it.** A thread's prompt carries the standing rules and
  `MEMORY.md`. `MEMORY.md` holds one index line per topic ('topic
  local-test-env: proxy-unset list, …'); the topic file with the details is not
  injected. So the next thread rediscovered it.
- **forze had no standing rules** for its first threads (dogfood read-out).
- **Other traps of the same kind** in forze's memory: the spawn `from` field
  (stale-main), the `A<n>: held|broken|unproven` record format.
- **The coordinator can already write rules.md** with DSH's own file tools
  (0011 row 12); nothing tells it not to, and nothing tells the owner if it
  does.

## 3. Current state

- **rules.md** lives at `<root>/projects/<id>/rules.md` (`index.js:265`),
  read by `readRules` (`index.js:271`) and injected before memory as
  `<project-rules>` (`index.js:286-297`), cut at `rulesMaxChars` (8000).
- **Only the owner writes it** through `POST /sensencajo/project` with
  `changes.rules` (0011 row 5), from Settings › Standing rules. The hint says
  'Only you write them'.
- **Coordinator tools** register at `index.js:2004-2012`: spawn, memory append
  and rewrite, message, close, checklist, review brief and record, watch.
- **The rollover handoff** (`index.js:985-987`) asks the old coordinator for
  under 400 words and says 'call no tools'.
- **The project page** (`client.js:2245`) shows Coordinator and Spend, then
  Threads, Pull requests, Quality and Setup.

## 4. Goals / Non-goals

**Goals**

- A lesson two threads paid for reaches every later thread, once the owner
  agrees.
- The owner decides each rule in one click, with the evidence in front of them.
- No extra model run: the coordinator already reads every report.

**Non-goals**

- **The coordinator writing rules.** A rule reaches every session; a wrong one
  (skip the slow tests, commit with `--no-verify`) spreads to every thread.
- **Editing a proposal before adding it.** The owner adds it, then edits the
  rules in Settings as today.
- **Guarding rules.md against DSH's file tools.** 0011 row 12 stands; the
  coordinator's rules forbid it instead.

## 5. Design

### 5.1 The tool

`sensencajo_propose_rule`, on coordinators only, with:

- `rule`: the rule as a thread should read it, 1 to 600 characters after trim.
- `threads`: 2 to 10 thread session ids of this project, open or archived.
- `why`: what happened in those threads, 1 to 1000 characters after trim.

It refuses, with these errors:

- `'{id} is not a thread of project {name}'`
- `'a rule needs two or more threads that show it'`
- `'the standing rules already say this'` when the normalized rule occurs in
  the normalized rules.md.
- `'this rule is already proposed'` when a pending proposal has the same
  normalized text.
- `'the owner dismissed this rule'` when its normalized text is in
  `ruleDismissed`.
- `'5 rules already wait for the owner'` when 5 are pending.

Normalized: lower case, every run of whitespace one space, trimmed.

On success it stores `{ id, rule, why, threads, at, by }` (id counts up per
project; `by` is the coordinator's session id), counts `rulesProposed`, and
returns `'Proposed rule {id}; the owner adds or dismisses it in the panel.
Until then, keep giving threads what they need in their tasks.'`

### 5.2 When the coordinator proposes

A new line in the coordinator's rules, after the memory lines:

> - When the reports of two or more threads show the same setup step, trap or
>   fix that a standing rule would have saved them, call
>   sensencajo_propose_rule: the rule in one or two sentences a thread can
>   follow, the threads, and what happened. Propose only what every later
>   thread in this project needs. Never propose a rule that skips, weakens or
>   works around a check, a review or the owner's rules, and never edit
>   rules.md yourself.

The rollover handoff prompt gains one item: 'rules worth proposing that two or
more threads' reports support and you have not proposed, one line each with
the threads'. The successor's rules add: 'If your handoff lists rules worth
proposing, propose each.'

### 5.3 The owner's side

- **A Proposed rules card** on the project page, between the Coordinator/Spend
  row and Threads, shown only while a proposal waits.
- **Each proposal** shows the rule (pre-wrapped), 'Why: {why}', and 'Seen in:'
  with each thread's task cut to 60 characters (no session id, branch or path,
  as 0028 row 13 keeps rows).
- **Two buttons**, icon and text: **Add to rules** and **Dismiss**.
- **Add** posts `{ projectId, id, action: 'add' }` to `POST /sensencajo/rule`
  (owner-only). The route appends the rule to rules.md, after a blank line when
  rules.md is not empty; removes the proposal; counts `rulesAdded`. It refuses
  `'the standing rules would pass {max} characters; shorten them in Settings
  first'` when the result exceeds `rulesMaxChars`.
- **Dismiss** posts `action: 'dismiss'`: removes the proposal, adds its
  normalized text to `ruleDismissed` (the newest 100 kept), counts
  `rulesDismissed`.
- **The state route** carries `ruleProposals` per project, each thread given
  as its task.

### 5.4 Where else the owner sees it

The dashboard's project row signal reads '{n} rule(s) proposed' while any wait,
after the signals that already outrank it. (OPEN, row 10.)

## 6. Tests

1. The tool stores a proposal and counts it; each refusal in §5.1 with its
   exact text.
2. The coordinator's rules carry the §5.2 line; the handoff prompt its item.
3. Add appends after a blank line (or alone in an empty file), removes the
   proposal, counts; the length refusal.
4. Dismiss removes and remembers; the same rule proposed again is refused.
5. The route answers 403 to anyone but the owner.
6. The card renders rule, why and tasks, no session id, and its buttons post
   the right action.

## 7. Out of scope

- **A retrospective pass** that reads past sessions with a cheap model to find
  rules the coordinator missed. Add it only if, after a backlog run, proposals
  turn out rare while threads still repeat the same traps.
- **Proposals from threads or reviewers.** They see one thread; the
  coordinator sees them all.
- **Proposed changes to checks, check files or skip globs.** Those stay the
  owner's alone (0016, 0034, 0037).

## 8. Risks

- **A thread report steers the coordinator** into proposing a harmful rule. The
  owner reads every proposal and its evidence before it reaches anyone.
  Accepted.
- **Noise.** Two-thread evidence, 5 pending at most, and dismissed rules never
  return. Accepted.
- **The rules grow past `rulesMaxChars`** and get cut at injection. Add refuses
  past the limit. Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Propose, add, dismiss.** All of §5, rows 1–11.
