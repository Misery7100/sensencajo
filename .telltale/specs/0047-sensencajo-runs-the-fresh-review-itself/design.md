# Spec 0047 — Sensencajo runs the fresh review itself

- **Status:** ✅ Implemented — phase 1 built 2026-12-25: when a thread with criteria reports done, sensencajo has a fresh reviewer read the change on the owner's reviewer model and sends the coordinator one report with the verdict in it; when no review can run, the report says why. Seen live on forze the same day, in the reports of forze-66 to forze-70.
- **Scope:** when a thread with a contract reports done and owes a review,
  sensencajo writes the brief, starts the reviewer, records its verdict and
  only then sends the coordinator the report, with the verdict in it. It
  touches `index.js`, `store.js`, `README.md` and tests. Contract changes: a
  done report reaches the coordinator after its review, not before; the report
  gains a Review part; the coordinator's rule for a done report changes. Not
  covered: the brief's own text (0048), a setting to turn it off, reviews of
  threads without a contract.
- **Related:**
  - 0022 rows 6 to 8 (brief, record, a review owed); 0031 rows 3 to 7, 17 and
    23 (the brief's file, the reviewer's reply and model); 0037 rows 1, 4, 5
    and 10 (the commit a review saw, carried reviews).
  - 0002 row 2 (one wake per turn), 0015 row 12 (a pending report is sent at
    start), 0024 (a coordinator's subagents are read-only), 0026 (pause).
  - DSH's `dsh-subagent`: `startActivation`, delivery `caller`.

---

## 1. Summary

The review of a finished thread starts without the coordinator. It hears once,
when both the report and the verdict are there.

## 2. Motivation

Read from forze's session logs, 20 to 25 December 2026 (120 hours, $67.63 at
list prices):

- The coordinator is 56% of the cost. 148 of its turns took a done report,
  called the brief tool and started the reviewer: $8.80, 13% of everything,
  3.4 model calls and 55 seconds each on a context of about 136,000 tokens.
- 144 more turns took the reviewer's answer and recorded it: $8.03.
- Nothing in the first kind needs judgment. The brief, the prompt and the
  model all come from sensencajo.

## 3. Current state

- `wake()` in `index.js` builds the report, sets `thread.reviewOwed`, stores
  `thread.pendingReport` and sends it with `deliverReport`.
- `sensencajo_review_brief` writes `<home>/reviews/<thread>.md` and tells the
  coordinator which subagent to start. `sensencajo_review_record` reads the
  reviewer's reply from its log, parses it (`store.js::parseReview`) and stores
  `thread.review`.
- `resendReports()` sends a stored pending report at start.
- DSH's `ctx.subagents.startActivation({ provider, label, prompt, parent,
  agentOptions, signal, delivery })` starts a subagent for a host plugin. With
  delivery `caller` the parent hears nothing; the caller gets a `result`
  promise with `output` and `stopReason`, and a `dispose()`. The service and
  its `spawn` provider are mounted for the whole host (`dsh-base`), not inside
  a preset.
- DSH's list of models an agent may name for a subagent binds DSH's own tool,
  not a host plugin.

## 4. Goals and non-goals

Goals:

- One coordinator turn per finished thread turn instead of two.
- The review runs on the owner's reviewer model every time.
- Nothing is lost when a review cannot run: the report then goes out as today.

Non-goals:

- Deciding on the verdict. Rework, acceptance and closing stay with the
  coordinator.
- Running several reviewers for one report.

## 5. Design

### 5.1 When

Where `wake()` sets `thread.reviewOwed` (a done report with a contract, no
failed check, no carried review, not a pull request round), and the project is
not paused. The report is stored as `pendingReport` first, as today.

### 5.2 The reviewer

1. Write the brief, with the code the brief tool uses, to the same file.
2. Load the coordinator's session and start one subagent of it: provider
   `spawn`, label `Review of <branch>`, delivery `caller`, the prompt `Read
   <path> and do what it says.`, and the reviewer model.
3. Wait for its result, 45 minutes at most.
4. Record its reply with the code the record tool uses.

It is the coordinator's subagent, so 0024's read-only sandbox and denied tools
apply to it, DSH shows it under the coordinator, and its cost counts there.

### 5.3 What the report says

After the report's own text:

```
Review: 3 held (A1, A2, A4), 1 broken, 1 departure.
A3: broken — tests/test_x.py::test_y fails on an empty list
omits: the README still names the old flag, README.md:40
Full reply: /home/…/reviews/<thread>.reply.md
```

The first line counts. Then every line of the reply that carries a verdict
other than held, or a departure, as the reviewer wrote it, 4,000 characters at
most. The whole reply is in the file.

When no review came: `Review: not run, <why>.`

### 5.4 When it stops

The review ends early when its thread starts another turn, when sensencajo
unloads, or after 45 minutes. In the first and last case the report goes out
with `Review: not run, …`. When sensencajo unloads, nothing is sent; the
pending report goes out at the next start, as today.

### 5.5 The coordinator's rule

The done line under Reports says that the report carries the verdict, and when
to use the two tools: only when it says `Review: not run` or has no Review
part.

## 6. Tests

`test/coordinator.test.js`, with a stand-in for DSH's subagent service shaped
like the real one:

1. A done report is held until the review ends, then sent once, with the
   counts, the lines that are not held, and the file's path; the review is
   recorded and nothing is owed.
2. The subagent's parent, provider, label, delivery, prompt and model.
3. The report goes out as `not run` for: no service, a start that throws, a
   result that is not completed, a reply that names no criterion, 45 minutes,
   a new turn of the thread.
4. A paused project starts no review. A carried review starts none. A thread
   without a contract, a failed check and a round start none.
5. Unloading stops the review and sends nothing; the next start sends the
   pending report, and the review is still owed.
6. The rule's text.

A scratch run against DSH's own packages: the real subagent service, agent loop
and session store, with only the model a stand-in.

## 7. Out of scope

- **A switch to turn it off.** Nobody has asked; the two tools still work.
- **A second try when a reviewer fails.** The coordinator starts one by hand.
- **The panel.** A thread under review shows `review owed`, which is true.

## 8. Risks

- **The coordinator hears of a finished thread later,** by the review's median
  of 4 minutes, 18 at the 97th percentile. It could do nothing with the report
  before the review anyway. Accepted.
- **The reviewer's reply is a model's text in the coordinator's context.** So
  it was; now capped at 4,000 characters. Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The review before the report.** All of §5. Live check on forze: a done
  thread's report arrives with a Review part, and the coordinator starts no
  reviewer.
