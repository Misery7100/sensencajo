# Spec 0052 — One review per report, and a design pass when a class of defect comes back

- **Status:** 🚧 In progress — phase 1 built 2026-12-25: threads start no reviewer of their own change, and a kind of defect that comes back stops the patching and gets a design pass, whoever found it. Next: a live check on forze after a DSH restart.
- **Scope:** two protocol texts in `index.js` and their tests. A thread starts
  no reviewer of its own change and the coordinator asks for none; when a kind
  of defect comes back, the coordinator orders a design pass instead of another
  patch. No stored data, tool or message format changes.
- **Related:** 0047 (sensencajo runs the review); 0021 row 6, 0030 row
  12 and 0020 row 11 (rework and escalation); 0043 rows 15 and 18 (the line this replaces); 0015 rows 2 and 3 (the protocols).

---

## 1. Summary

Two rules for reviews and rework. sensencajo's review is the only one a report
gets. A kind of defect that comes back is designed away, not patched again.

## 2. Motivation

From 457 sessions of forze, 20 to 25 December 2026:

- In the 75 minutes after the restart that loaded 0047, sensencajo started 6
  reviews and threads started 7 of their own of the same changes, more than
  half of the review cost.
- Rounds from outside bots are the largest group of messages to threads, 66 of
  200. The coordinator marks them "not rework cap", so nothing limits them.
- Four threads kept getting new cases of one kind of defect and took 22% of all
  thread cost. The coordinator did send the kind back as a rule, as the
  protocol asks, and it broke again. The owner ended the last one, pull request
  #1266, by choosing a redesign.

## 3. Current state

- `index.js::threadProtocol` allows subagents "for read-only lookups" and never
  says who reviews the change.
- `index.js::coordinatorProtocol` says to send broken lines back at most twice,
  and to send a rule back as "for every X, Y" when a review breaks it a second
  time. Both lines speak of our review only, not of bots, CI or the owner.

## 4. Goals and non-goals

Goals: one review per done report; the second case of a kind of defect ends the
patching, whoever found it.

Non-goals:

- Counting kinds of defect in code. Whether two findings are one kind is a
  judgement; sensencajo cannot compute it.
- A limit on bot rounds as such. A new finding of another kind is new work.
- Splitting pull requests. Larger ones get more bot reviews, but not more per
  line.

## 5. Design

The decision rows are in [decisions.yaml](decisions.yaml).

### 5.1 One review

The thread's line on subagents also says to start none to review its change,
because sensencajo does that at the done report. A tool that refuses to finish
without a review, such as telltale at the end of a phase, is the one exception.
The coordinator's line on done reports says never to ask a thread for a review.

### 5.2 The design pass

The line about a rule broken a second time is replaced. At the second case the
coordinator sends no patch. A read-only subagent works out the whole kind:
every place, state and order of events it can occur in, and one mechanism that
settles them all. That goes into the spec and back to the thread as one round.
If the kind breaks once more after that, the owner decides.

### 5.3 Rejected

- **Only extend the two-round limit to bots.** Escalating to a stronger model
  repeats the patching; the logs show the approach was wrong, not the model.
- **Keep "send it back as a rule" for the second case and design at the third.**
  That rule was followed on forze, and the same kinds broke again.

## 6. Failure modes

- The coordinator takes two different findings for one kind: one design pass
  too many, about $0.13.
- A project's memory says otherwise, as forze's does. The owner has the
  coordinator correct it; the protocol cannot see it.

## 7. Phasing

- **Phase 1:** both texts and their tests.
