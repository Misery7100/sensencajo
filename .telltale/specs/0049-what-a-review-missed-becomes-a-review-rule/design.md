# Spec 0049 — What a review missed becomes a review rule

- **Status:** 🚧 In progress — phase 1 built 2026-12-25: the coordinator proposes a review rule when a bot, CI or the owner finds what a review missed; once the owner adds it, every review brief of the project carries it. Seen live on forze 2026-12-25: four review rules proposed. Next: a rule the owner adds, seen in the next review brief.
- **Scope:** the coordinator can propose a rule for reviewers when a bot, CI or
  the owner finds a defect in a change whose review held; the owner adds or
  dismisses it as they do a standing rule, and every review brief of the
  project carries the added ones. It touches `index.js`, `store.js`,
  `client.js`, `README.md` and tests. Contract changes: the propose tool takes
  `for`; a project has review rules beside its standing rules; the brief gains
  a part. Not covered: rules across projects, finding misses without the
  coordinator.
- **Related:** 0040 (standing rules the coordinator proposes), all rows; 0022
  row 6 and 0031 row 3 (the brief); 0047 (who runs the review).

---

## 1. Summary

A defect that got past a review teaches the next one what to look for.

## 2. Motivation

forze, 20 to 25 December 2026: 55 of the 155 messages the coordinator sent back
to threads were rounds from outside review bots on changes our own review had
passed. 122 bot findings sit on 35 commits our review held without a broken
line; 91 of them were fixed later. The same kinds come back: 22 of the 55
rounds were cancellation, races or transactions. The reviewer never learns of
any of it, because its brief is built from the contract alone.

## 3. Current state

- `sensencajo_propose_rule` proposes a standing rule for threads, from two or
  more threads. The owner's Add writes it into `rules.md`, which every new
  session gets. Reviewers are the coordinator's subagents; their brief carries
  no rules.
- The Proposed rules card on the project page shows what waits.

## 4. Goals and non-goals

Goals: one short list per project of what its reviews missed, in the owner's
hands, in front of every reviewer.

Non-goals: a list that grows without end. It has a limit, and the owner can
edit it.

## 5. Design

- **The tool** gets `for`: `threads`, as today and when left out, or `reviews`.
  A review rule needs one thread, not two: one miss is enough to ask the next
  reviewer to look.
- **The rule** is what a reviewer should ask of any change, not the case at
  hand: "For every await in the change: what is left behind when the task is
  cancelled there?"
- **The owner** sees both kinds in the Proposed rules card, each marked with
  what it is for. Add puts a review rule into the project's review rules; the
  project's Settings show them under the standing rules, to edit. They are kept in
  sensencajo's store, not in a file.
- **The brief** carries them before its closing instructions, under "Look for
  these in the changed code, one by one; earlier reviews in this project missed
  them:".
- **The coordinator's rule** says when to propose one.

## 6. Tests

1. The tool with `for: 'reviews'` takes one thread; its refusals for repeated,
   pending and dismissed rules look at the right list.
2. Only the owner's Add writes it, to the review rules and not to `rules.md`.
3. The brief carries the rules, with and without a contract; an empty list adds
   nothing.
4. The card marks the kind; Settings shows and saves the list.

## 7. Out of scope

- **Measuring each rule.** The replay of 25 December 2026 measures one such
  list; the result is recorded in this spec's log.

## 8. Risks

- **A long list dilutes the review.** 4,000 characters at most. Accepted.
- **A rule from an outside bot's text.** The coordinator words it and the owner
  reads it before it counts. Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Propose, add, carry.** All of §5. Waits on 0047.
