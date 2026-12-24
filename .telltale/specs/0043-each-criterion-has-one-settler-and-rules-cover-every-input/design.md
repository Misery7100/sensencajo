# Spec 0043 — Each criterion has one settler, and rules cover every input

- **Status:** ✅ Implemented — phase 1 built 2026-12-22: a criterion may be settled by CI or the owner, and then neither the thread nor the reviewer answers for it and it no longer forces another review; rules for any input are written as "for every X, Y" with a check that generates inputs; a criterion counts only with a result. Seen live on forze: 9 of the last 21 threads had criteria for CI, and 15 reports named what is not settled.
- **Scope:** A criterion only CI or the owner can settle comes back from the
  review as unproven, and an unproven verdict makes every later done report owe
  a review. A rule written as a list of cases is broken by the next case. A
  report's `criteria="k/n"` counts a criterion the thread did not check.

  It touches:
  - `store.js`: the contract check and its text, the reviewer's brief, the
    reading of its reply, the count of criteria, the report, the pull request
    body.
  - `index.js`: the spawn tool's schema, the coordinator's and the thread's
    rules, the security checklist, the counters, the state route.
  - `client.js`: the opened row's criteria, three labels.
  - tests.

  Contract changes:
  - A criterion may carry `by: 'ci' | 'owner'` in `store.json`, the spawn tool
    and the state route.
  - The report line `Not named under Verified:` becomes
    `No result under Verified:`, and a done report may gain `Not settled yet:`.

  Not covered:
  - Running a change's tests on the base commit. That is a command for the
    owner's check, outside sensencajo.
  - Comparing the thread's claims with its log.
- **Related:**
  - 0022 (the contract and the review), whose rows 1, 2, 4, 6 and 7 it changes.
  - 0037 (a review that carries over), whose row 9 stands: this changes which
    criteria a review answers for.
  - 0036 row 5 (the project's check, run once), unchanged.

---

## 1. Summary

A criterion is settled by the reviewer unless the coordinator says CI or the
owner settles it. The thread and the reviewer leave those two kinds alone, a
done report names them as not settled yet, and they no longer cost a second
review. The rules tell the coordinator to write a rule that must hold for any
input as "for every X, Y" with a check that generates inputs, and tell the
reviewer and the thread to treat one failing input as its whole class. A
criterion counts in `criteria="k/n"` only when the thread gives a result for it.

## 2. Motivation

Read from forze's store and session logs on 2026-12-22: 29 threads, 91 reviews,
384 verdicts (356 held, 21 unproven, 7 broken).

- **Unproven means "I could not look".** All 21 unproven verdicts say the
  reviewer could not run the check or did not: a read-only sandbox, a coverage
  service that only CI reaches, a suite it skipped. None says it looked and the
  evidence was missing. forze-14's A3, a CI coverage number, came back unproven
  in 6 reviews. 12 of the 91 reviews followed a review whose only open verdicts
  were unproven; they wrote 19% of all review output tokens. Some of them also
  had new changes to read, so that is the most this can save.
- **One rule, four rounds.** "A request under a refused base URL is refused" was
  broken in four reviews in a row (A15, A19, A21, A25), each time by a spelling
  the tests did not list: an encoded semicolon, other encodings, a trailing dot
  on the host, an IPv6 zone. In at least three of the four the tests the
  criterion listed were green.
- **A count of names.** forze-29's last report says "Verified: not run — no code
  change; A5/A6/A9 unchanged from prior round" and carries `criteria="3/3"`. It
  is rare: 1 of 89 done reports would count differently.

## 3. Current state

- `store.js::checkContract` keeps `{ id, text, check }` per criterion;
  `contractText` prints them for the thread's first message and the brief.
- `parseReview` puts each criterion in held, broken, unproven or missing.
  `carriedReview` (index.js) carries a review only when the last three are empty
  (0037 row 9).
- A criterion whose check is "the project check" is already settled by
  sensencajo's own run, which the brief names (0036 row 5).
- `criteriaNamed` counts an id that appears anywhere after the last `Verified:`.
  The report, the counters, `lastNamed` and the pull request's ticks use it.

## 4. Goals / Non-goals

**Goals**

- A criterion the reviewer cannot settle never makes a review unproven.
- The coordinator and the owner see which criteria are still open, and with whom.
- A broken rule is fixed for its class of inputs, not one input a round.

**Non-goals**

- **Skipping a review.** Every done report owes one as 0037 decides. A contract
  keeps at least one criterion for the reviewer.
- **Reading CI's verdict per criterion.** The pull request watch (0042) reports
  the checks; the coordinator draws the conclusion.
- **Running a check a model wrote** (0016 row 1).

## 5. Design

### 5.1 Who settles a criterion

`criteria[].by` in the spawn tool is `reviewer`, `ci` or `owner`. Only the last
two are stored; `reviewer` and an empty string are the default and stored as
nothing, so every contract made before this spec reads the same.

- **First message and brief:** the criterion's line ends with
  `; settled by CI` or `; settled by the owner`.
- **Thread:** leaves it, and reports done without a result for it.
- **Reviewer:** gives no verdict on it, unless it can show it broken. A broken
  verdict on it counts like any other, since a shown failure is a failure
  whoever settles the criterion; held and unproven on it are dropped.
- **Done report:** a line `Not settled yet: A3 (CI), A5 (the owner)`.
- **Counts:** `criteria="k/n"`, `lastNamed` and the project's counters leave it
  out of both numbers.
- **Panel and pull request body:** the criterion's text ends with who settles it.

### 5.2 Rules that hold for any input

Prompt text only: the coordinator's rules, the security checklist, one line in
the reviewer's brief and one in the thread's rules.

### 5.3 A result, not a name

The text from one criterion id to the next is what the thread says about it. An
id followed only by separators (`A1/A2/A3 green`, `A1, A2: 12 passed`) takes the
text of the id after it. A criterion counts when that text has a word or a
number and does not say "not run". A section that opens with "not run" counts
nothing.

## 6. Tests

1. `by` is stored only for ci and owner; another value, and a contract with none
   left for the reviewer, are refused.
2. The first message and the brief mark them; the brief's extra line is there
   only when one is marked; the delta line leaves them out unless broken.
3. held and unproven on such a criterion are dropped, broken counts, and a reply
   that leaves it out names nothing missing.
4. A done report owes a review; after it, a done report with nothing changed
   carries the review though CI has not settled its criterion.
5. The report counts results: a list of ids, "not run" for one, and a section
   that opens with it; separators take the next id's text.
6. The panel and the pull request body say who settles a criterion.

## 7. Alternatives considered

- **A fourth verdict, "could not run".** The reviewer would still be asked, and
  still spend steps finding out. The coordinator knows when it writes the
  criterion.
- **Carry a review over unproven verdicts.** It would hide a criterion nobody
  has looked at. 0037 row 9 stands.
- **`by: 'check'` for the project's check.** The brief already says that run
  holds such a criterion (0036 row 5); a second way to say it adds code only.
- **A new review tool for rules.** What failed was the criterion's wording: the
  reviewers found each spelling as soon as they looked.
- **Matching each claimed result with the thread's log.** Of 128 test counts
  claimed in forze, at most 2 had no run behind them.

## 8. Risks

- **The coordinator marks too much `ci`.** At least one criterion stays with the
  reviewer, the done report names the rest, and the reviewer can still show one
  broken.
- **A "for every" check that generates only easy inputs.** The reviewer is told
  to try inputs beyond the listed ones; the listed failing cases stay in.
- **"not run" inside a real result** ("12 passed, 3 not run") does not count.
  The report then says so, and its text is right there. None of 89 forze reports
  had it.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1:** all of it.
