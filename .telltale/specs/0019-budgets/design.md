# Spec 0019 — Budgets

- **Status:** ✅ Implemented — phases 1–2 built 2026-12-17 and checked live by the owner: spend counted per local day; daily and weekly USD budgets per project; the card shows spend against them; at a reached budget the coordinator's spawns are refused and the owner's are warned; the coordinator is told at 80% and at the cap, and when a thread spends past the runaway amount without reporting.
- **Scope:** A daily and a weekly spending budget per project, in USD, counted from the
  0006 usage ledger. It covers four things. A per-day ledger, so spend can be counted
  per day and per week. Budget fields in the project Settings dialog. A spend line on
  the project card. And at the cap, a refusal of the coordinator's spawns. Phase 2
  adds three more: messages to the coordinator at 80% and at the cap, a warning when one
  thread spends too much without reporting, and the protocol lines that say what the
  coordinator does with them. Touches `index.js`, `store.js` and `client.js`.
  Contract changes:
  - a new `project.spend`, `project.budget` and `project.budgetAlerts`;
  - a new global setting, `runawayUsd`;
  - one new refusal in the coordinator's spawn tool, and a warning on the owner's
    spawns;
  - two new kinds of message to the coordinator.

  Not covered: stopping running threads or the coordinator, token budgets, a global
  or monthly budget, and notifications outside DSH.
- **Related:** 0006 (ledger rows 1–4, cost rows 7–8, recount row 11, report usage
  row 10), 0015 (coordinator protocol row 2; open-thread cap rows 8–9, whose check this
  sits beside), 0012 and the global defaults (Settings › Sensencajo), 0002 row 1
  (hub-and-spoke: alerts go to the project's own coordinator only).

---

## 1. Summary

A project can carry a daily and a weekly budget in USD. Its spend counts:

- the coordinator, its threads and all their subagents;
- archived threads.

It is priced with the 0006 price list. The project card shows `Today $4.10 of $5 ·
week $12.30 of $30`, amber from 80% and red at the cap. At the cap, the coordinator
can start no new threads. The owner still can, and is warned. Running threads are
never stopped.

Phase 2 tells the coordinator once at 80% and once at the cap. It also tells the
coordinator when one thread spends more than a set amount (default $1) without
reporting, which is the sign of a loop.

## 2. Motivation

0006 shows what each thread and project has cost, but nothing acts on it. A
coordinator on the expensive model can keep spawning threads all night; a thread can
loop inside one long turn and never report. The research report's roadmap (step 10)
asks for "a soft alert at ~80% of a per-project daily or weekly cost; refuse new
spawns at the cap; a per-thread turn warning". That mirrors LiteLLM's soft budget and
team budget. The owner chose (2026-12-17):

- per-project daily and weekly USD budgets;
- at the cap, refuse only the coordinator's spawns;
- tell both the panel and the coordinator;
- for the runaway warning, use cost since the last report, which catches a loop
  inside one turn where a turn count would not.

Token budgets are rejected: `totalTokens` counts cache reads, which cost 2–3% of a
miss on DeepSeek, so a token cap overstates spend many times over (report §cost).

## 3. Current state

- **The ledger (0006).** `index.js::foldNew` folds each `assistant/message` call into
  its root's ledger:
  - a thread's goes into `thread.usage`;
  - a coordinator's goes into `project.coordinatorUsage`;
  - each is keyed `'<provider>/<model>'` → `{ offPeak, peak }` → `{ miss, hit, write,
    out, calls }`.

  A thread also keeps `thread.unreported`: what its next report has yet to count.
  These ledgers sum the whole history and have no day dimension. `usageCost(prices,
  ...ledgers)` prices them at read; `recountUsage` clears them and refolds every
  log.
- **Cost at read.** `panelState` builds each usage figure with `usageSummary` and
  `usageCost(storedPrices(), …)`. A model without a price makes the figure carry
  `unpriced` instead of `cost`.
- **Spawns.** `spawnThread(caller, {…})` is the one path for every new thread:
  - the coordinator's `sensencajo_spawn_thread` tool (index.js, `spawnTool`);
  - the `/sensencajo thread` command;
  - the panel's `POST /sensencajo/thread` route.

  It calls `checkOpenThreads(project)` before any session is made, and again right
  before the thread is stored (0015 rows 8–9). Its reply is text. The route answers
  `{ text, warning? }`, and the panel shows a warning with `savedWithWarning`.
- **Project settings.** `editProject({ id, options })` checks and applies each field.
  The owner-only `POST /sensencajo/project` route reaches it with typed fields
  (`checks: 'object'` among them). The panel's `SettingsModal` in `client.js` edits
  them in groups.
- **Coordinator messages.** Reports go to the coordinator through `deliverReport`, as
  a `followup` of a user message with its own kind (`sensencajo-report`). An archived
  coordinator is skipped (0010).
- **Global settings.** `store.data.defaults`, edited on Settings › Sensencajo through
  `setDefaults`, which keeps keys it does not know.

## 4. Goals / Non-goals

Goals:

- the owner sees each project's spend against its budgets at a glance;
- the coordinator cannot start new work past a budget;
- the owner can still work past it, knowingly;
- the coordinator learns early (80%) and at the cap, once each;
- a thread spending without reporting is flagged to its coordinator.

Non-goals:

- stopping running work: a thread mid-commit is never cut off;
- exact real-time enforcement: spend is counted at each turn's end and each
  subagent's end, so a cap can be passed by what is in flight;
- budgets in tokens, a global budget, monthly budgets;
- alerts outside DSH (mail, desktop notifications).

## 5. Design

### 5.1 Spend per day (P1)

Every call folded into a root's ledger is also folded into
`project.spend['YYYY-MM-DD']`. That is a ledger of the same shape, and the key is the
call's local calendar day on this machine. A local day matches the owner's day; peak
hours stay in UTC (0006 row 5).

Thread calls go to the thread's project, and coordinator calls to its own project.
Days more than 13 days before today are pruned at each fold. A recount (0006 row 11)
clears `project.spend` with the other ledgers and rebuilds it from the logs.

Today's spend is `usageCost(prices, spend[today])`. The week's is the same over the
days from the latest local Monday through today. A model with no price counts $0. The
card then says so (§5.3), so an unpriced project never reads as over budget.

### 5.2 Budget fields (P1)

`project.budget = { daily?, weekly? }`, each a number above 0 in USD; absent means
none. The project Settings dialog gains a **Budget** group with two inputs:

- **Daily budget (USD)**
- **Weekly budget (USD)**

Each is empty for none, with the hint "Spend of the coordinator and all threads,
priced with Settings › Sensencajo › Prices. At the cap the coordinator can start no
new threads." The owner-only project route carries `budget: 'object'`.

`editProject` refuses with `budget.daily must be a number above 0, or null to remove
it`, and the same for weekly. New projects start with no budget.

### 5.3 The card (P1)

When a project has a budget, its card head gains a spend line after 'Used'. It shows
`Today $4.10 of $5`, `week $12.30 of $30`, or both joined by ` · `, with two
decimals. A part turns amber from 80% of its budget, and red at or past 100%. When
any model of the period is unpriced, the line's title reads `No price for <models>:
not counted`.

### 5.4 The cap (P1)

`spawnThread` checks the budgets beside `checkOpenThreads`, before any session is
made. When the spawn comes from the coordinator's tool and today's spend has reached
the daily budget, the tool is refused with:

> project <id> has spent $<today> of its $<daily> daily budget; new threads wait until tomorrow or until the owner raises it

The weekly form is:

> project <id> has spent $<week> of its $<weekly> weekly budget; new threads wait until Monday or until the owner raises it

The owner's spawns go ahead: the command, the panel's New thread and its route. Their
reply carries the warning `over budget: $<today> of $<daily> today`, or the weekly
form `$<week> of $<weekly> this week`. The route sends it as `warning`, and the
dialog shows it as `savedWithWarning`.

Messages to threads, reports, resolve and archive are never refused by a budget.

### 5.5 Alerts to the coordinator (P2)

After each fold into one of a project's roots, sensencajo compares today and the week
with the project's budgets. Each budget sends at most one message per period per
level, and only to the project's own coordinator, never an archived one. The
messages are `followup` user messages of kind `sensencajo-budget`:

> Budget: project <name> has spent $<spend> of its $<budget> <daily|weekly> budget (<pct>%). Finish what is running and start nothing new without asking the owner.

> Budget: project <name> has reached its $<budget> <daily|weekly> budget ($<spend>). New threads are refused until <tomorrow|Monday>; running threads go on. Tell the owner.

Sent levels are recorded in `project.budgetAlerts` under keys like
`'daily:2026-12-17'` and `'weekly:2026-12-14'` (the Monday), with the values `soft`
or `cap`. They survive a restart, and a recount sends nothing twice. Keys older than
14 days are pruned.

### 5.6 Runaway threads (P2)

A global setting on Settings › Sensencajo, **Runaway alert (USD)**, stored as
`defaults.runawayUsd`: default 1, 0 for off. After each fold into a thread's tree,
when the cost of `thread.unreported` passes it, the thread's coordinator gets once:

> Thread <name> (<session>) has spent $<cost> since its last report without reporting. Check on it with sensencajo_message_thread; if it does not answer, ask the owner to stop it.

The flag `thread.runawayAlerted` is set then and cleared when the thread's next report
is sent. A thread on unpriced models counts $0 and never trips it.

### 5.7 The protocol (P2)

The coordinator's protocol (0015 §5.1) gains one rule after the close rule:

> A budget message: start no new thread, let running ones finish and report, and tell the owner. A runaway message: ask the thread where it stands with sensencajo_message_thread; if it does not answer, ask the owner to stop it.

## 6. Tests

- Spend per day: calls on two local days land in two day keys. A recount rebuilds
  them. A day older than 13 days is pruned.
- The coordinator's spawn is refused at the daily cap and at the weekly cap, with the
  texts above. The owner's route spawn goes ahead and carries the warning.
- The card line, its amber and red marks, and the unpriced title.
- `editProject` refuses a budget of 0, a negative one or text, and `null` removes it.
- P2: one soft and one cap message per period, none after a restart or a recount. A
  runaway message is sent once, and again only after a report. None is sent to an
  archived coordinator.

Live check (P1): set a tiny daily budget ($0.01) on a scratch project. Ask its
coordinator to start a thread and expect the refusal text. Start one yourself from
New thread and expect the warning. The card shows the line in red.

## 7. Out of scope

- Stopping running threads or the coordinator at the cap.
- Budgets in tokens; a global or monthly budget.
- Notifications outside DSH.
- Off-peak batches (roadmap step 12), which build on this.

## 8. Risks

- **Spend lags by one turn.** A turn's calls are folded when it ends, so a long
  turn can carry a project past its cap before the refusal applies. The cap is a
  guard against runaway spending, not exact accounting.
- **Unpriced models count $0.** A project on unpriced models never reaches its budget;
  the card's title says what is not counted.
- **The owner's machine changes timezone.** Day keys already stored keep their old
  day. Only the budgets around the change are affected.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Spend per day, budgets, card, cap.** §5.1–5.4, rows 1–6. About 2.5 hours.
  Live check as in §6.
- **P2 — Alerts, runaway, protocol.** §5.5–5.7, rows 7–9. About 1.5 hours. Live
  check: with a budget just above today's spend, run one small thread and expect the
  80% message in the coordinator.
