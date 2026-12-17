# Spec 0025 — Threads that start when their model is cheapest

- **Status:** ✅ Implemented — phases 1–2 built 2026-12-17 and checked live by the owner: a spawn with start: 'cheap' waits until the owner's price list says the thread's model is at its lowest factor (outside its hours when peakFactor is above 1, inside when below 1), is kept in store.json across restarts, started by a minute check once DSH's services are up, can be cancelled with the close tool, and reports a failed start to the coordinator; each project card lists its queued starts with when they start, on which model and at what factor, and a Cancel button that tells the coordinator when it queued the start.
- **Scope:** Lets a thread wait to start until its model's configured price is at its
  lowest. The cheap window is read from the owner's price list in Settings › Sensencajo
  (spec 0006): each model's `hours` and `peakFactor`. A factor above 1 makes the
  hours the expensive time; a factor below 1 makes them the cheap time. Nothing about
  any provider is built in. A waiting start is kept in `store.json`, started by
  sensencajo when the window opens, survives a restart, and can be cancelled. Touches
  `index.js`, `store.js`, `client.js` and their tests. Contract change: the spawn tool
  and the slash thread command gain `start`; `store.json` gains `queued`;
  `/sensencajo/state` gains each project's queued starts. No new event types
  (0001 row 2), no new thread wake (0002 row 2), no model text to the shell (0016 row 1).
- **Related:** 0006 (prices, `hours`, `peakFactor`, `isPeak`), 0009 and 0020 (how a
  spawn picks its model), 0019 (budgets, the open-thread cap, `tellCoordinator`), 0017
  (the close tool), roadmap step 12 in `reports/Sensencajo orchestration and cost.md`
  ("Off-peak batches").

---

## 1. Summary

The coordinator, or the owner through the slash command, can spawn a thread with
`start: 'cheap'`. If the thread's model is already in its cheapest period, the thread
starts at once, as any spawn does. Otherwise sensencajo checks the arguments now,
keeps the spawn in `store.json`, and starts it at the first minute the model's price
drops to its lowest. The reply says when that is and why.

## 2. Motivation

Thread spend is the bulk of a project's bill, and its price depends on when it runs.
The owner's price list (2026-12-18) has two kinds of windows:

| Models | `hours` | `peakFactor` | Cheapest |
|---|---|---|---|
| `deepseek-account/*` | `Mon-Fri 01:00-04:00, 06:00-10:00` | 2 | outside the hours |
| `qwen-token-plan-individual/*` | `22:00-08:00` | 0.5–0.6 | inside the hours |

Work that nobody needs before tomorrow (a refactor batch, a dependency sweep, a
second opinion) can run for half the price or less if it starts at the right time.
Today the coordinator would have to remember to spawn it later, and nothing would
wake it then.

The ledger shows the gap is real. On 2026-12-17, test-3 sent 121 of its 191
qwen-plan calls at full price, outside `22:00-08:00` (`store.json`,
`projects.test-3.spend`, the `offPeak` buckets).

## 3. Current state

- **Prices.** `store.data.defaults.prices` holds a list of
  `{ provider, model, hit, miss, output, hours, peakFactor }`, checked by `checkPrices`
  (`store.js:141`). `peakFactor` is any number ≥ 0 and defaults to 1. `hours` is ''
  (no window) or a string `parsePeakHours` reads: optional days, then UTC ranges, which
  may cross midnight (`store.js:75`). `isPeak(time, hours)` tells whether a minute is
  inside them (`store.js:98`). The ledger multiplies a bucket's price by `peakFactor`
  when it was spent inside `hours` (`store.js:186`).
- **Spawning.** `spawnThread(caller, args)` (`index.js:922`) checks the project, the
  contract, the open-thread cap, the budget (spawn tool only), the dir, and the
  routed preset and model, then creates the session and worktree. The model a
  thread starts on is the named `provider`/`model`, else the project's
  `threadDefaults`, and with an empty model `agentDefaultModel.currentSelection()`
  (`index.js:952`).
- **Messages to the coordinator.** `tellCoordinator(project, text, kind)`
  (`index.js:1867`) sends a follow-up, as the budget alerts do. It is not a thread wake.
- Nothing in sensencajo runs on a timer except its own saves.

## 4. Goals / Non-goals

**Goals**

- A thread can wait for its model's cheapest period, computed from the owner's prices
  for that model.
- A waiting start survives a DSH restart, and the owner and the coordinator can see
  and cancel it.
- A start that fails when its time comes is reported to the coordinator, not lost.

**Non-goals**

- Pausing a running thread when its model's price rises. A thread started in the
  cheap window runs until it reports.
- Choosing a cheaper model. The model is the spawn's, as today.
- Waiting for the coordinator's model to be cheap. Reports wake the coordinator
  whenever threads finish.
- Using DSH's schedule service. A timer in sensencajo, reading `store.json`, is
  enough, and it keeps the queue in one place.
- Starting anything while DSH is not running. A start that falls due while DSH is
  down starts at the next check after DSH comes back, if the window is still open.

## 5. Design

### 5.1 The cheapest period of a model (P1)

`cheapestStart(price, now)` in `store.js` returns the first minute, from `now` on,
at which the model pays its lowest factor:

- No price entry, `hours` empty, or `peakFactor` equal to 1: every minute costs the
  same, so it returns `now`.
- `peakFactor` above 1: the first minute outside `hours`.
- `peakFactor` below 1: the first minute inside `hours`.

It walks forward one minute at a time, at most 8 days, so day ranges and midnight
crossings follow `isPeak`. If no such minute exists within 8 days, it returns `now`.

### 5.2 The spawn option (P1)

`sensencajo_spawn_thread` gains `start`: `'now'` (the default) or `'cheap'`. The
slash command takes `start=cheap`. Other values are refused with
`start must be now or cheap`. An escalation (`escalates`) with `start: 'cheap'` is
refused with `an escalation starts now`.

With `start: 'cheap'`, sensencajo resolves the model the thread would start on, by
the same rule as a spawn (§3), and looks up its price.

- If `cheapestStart` returns the current minute, the spawn goes ahead at once.
- Otherwise sensencajo first checks everything a spawn checks that does not depend
  on the time: the project, the dir, the contract, the routed preset and model.
  Then it stores the spawn, and replies:

> `queued <id>: starts at <YYYY-MM-DD HH:MM> UTC, when <provider>/<model> costs <factor>× (<hours>); now <current factor>×`

The open-thread cap and the budget are checked when the thread starts, not when it
is queued.

### 5.3 The queue (P1)

`store.data.queued` maps an id `queued-<n>` to
`{ projectId, args, queuedAt, by }`. `args` holds the spawn's arguments as given,
and `by` is `tool` or `command`.

Once a minute, and once at start, sensencajo looks at every queued entry:

- It resolves the model again and computes `cheapestStart` from the current price
  list, so a price edit, or a change to the project's default model, moves the start.
- An entry whose start has come is removed from the queue and spawned through
  `spawnThread`, with the coordinator as caller when it is live.
- If that spawn fails (the cap, a budget, a model the catalog now refuses), the entry
  is dropped and the coordinator is told, through `tellCoordinator` with kind
  `queued`:

> `queued <id> did not start: <error>. Its task: <first 200 characters of the task>`

The timer is unref'd, so it never keeps the process alive.

### 5.4 Cancelling (P1)

`sensencajo_close_thread` accepts a queued id. Either action removes the entry and
replies `queued <id> cancelled; it never started`. Deleting or archiving a project
drops its queued entries.

### 5.5 The coordinator's line (P1)

The coordinator protocol gains, in its "Who does what" list:

> - When the owner says work can wait or should run cheaply, spawn it with start: 'cheap'; tell the owner when it starts.

### 5.6 The panel (P2)

`/sensencajo/state` carries each project's queued entries as
`{ id, task, startsAt, model, factor }`, with `startsAt` and `factor` computed as in
§5.3. The project card lists them under its threads:

> Queued: `<task, one line>` — starts `<HH:MM> UTC`, `<provider>/<model>` at `<factor>×`

Each entry has a **Cancel** button, with text, through an owner-only route
`POST /sensencajo/queued/cancel { id }`.

## 6. Tests

- `store.test.js`: `cheapestStart` with a factor above 1 (Mon–Fri hours, including a
  Friday evening that waits for nothing and a Monday 03:00 that waits until 04:00),
  below 1 (`22:00-08:00`, crossing midnight), exactly 1, empty hours, no price, and
  hours that leave no cheaper minute.
- `coordinator.test.js`:
  - a cheap spawn inside the window starts at once;
  - outside the window it replies with the start time and creates no session;
  - a bad dir or contract is refused at queue time;
  - an escalation with `start: 'cheap'` is refused;
  - the minute check starts the entry when its time comes, through `spawnThread`;
  - a failed start drops the entry and tells the coordinator;
  - the close tool cancels;
  - a restart keeps the queue and re-arms the check.
- `client.test.js` (P2): the queued line and its Cancel button.

## 7. Out of scope

- **Ending before the window closes.** The window decides only when a thread starts.
  If long threads are seen running far into the expensive period, a later spec can
  add "start only if at least N minutes of the window remain".
- **A queue for the coordinator.** Its turns follow reports.
- **Per-project windows.** Prices are global, as in 0006.

## 8. Risks

- **A clock or price list that is wrong** starts threads at the wrong time. The reply
  and the panel show the start time and factor, so the owner sees it.
- **Many queued starts open at the same minute.** The open-thread cap refuses the
  ones over the cap, and the coordinator is told about each. The coordinator can
  re-queue them.
- **The default model changes** between queueing and starting. §5.3 resolves it
  again, so the thread starts in the new model's window, on the new model, as an
  immediate spawn would.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Cheapest start, queue, cancel, protocol line.** §5.1–5.5, rows 1–8. About
  half a day. Live check: with a price whose window starts a few minutes from now,
  a cheap spawn queues and then starts on its own.
- **P2 — Panel.** §5.6, row 9. About 2 hours.
