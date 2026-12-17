# Spec 0006 — Usage ledger and cost

- **Status:** 🚧 In progress — phases 1–2 built 2026-12-17 and checked live by the owner: tokens per model and peak period from DSH's logs, priced from a list in Settings; phase 3 built 2026-12-17: each price line carries its own UTC hours and multiplier, edited in a dialog, and a change of the lines recounts usage; its live check is pending. Next: usage in reports (P4).
- **Scope:** sensencajo counts the tokens every thread and coordinator spends, their
  subagents included, split into cache miss, cache hit, cache write and output, per
  model and per peak or off-peak hour; prices them from a list the owner keeps in DSH
  Settings › Sensencajo; shows tokens, cache-hit share and cost per thread, coordinator
  and project; and puts one usage line in each report. Touches `index.js`, `store.js`,
  `client.js`. Not covered: budgets and spend caps (roadmap #10, a later spec),
  quality figures such as rework rounds (the owner declined them for now), history
  charts.
- **Related:** 0001 row 7 (LOCKED: no model or provider ids in code), 0002 row 2
  (LOCKED: a report reaches the coordinator once), 0015 (report format), 0016 (check
  line in reports), research report `reports/Sensencajo orchestration and cost.md`
  §"Cache hits, not model choice, set the DeepSeek bill".

---

## 1. Summary

Every model call DSH makes is logged as an `assistant/message` event carrying its
provider, model, time and the provider's usage. sensencajo reads those events for the
sessions it owns and their subagents, adds them up per model and per peak or off-peak
period, and keeps the totals in `store.json`. The panel shows each thread's and
coordinator's total tokens and cache-hit share, and the project's sum. Once the owner
prices a model in Settings, the panel shows cost too, and each report tells the
coordinator what its thread's turn used.

## 2. Motivation

The owner asked for cost transparency, and the research found that cache hits, not
model choice, set the DeepSeek bill: coding-agent loops served 98.6% of input from the
prefix cache, so a cache-hit share falling is the first sign of waste. The panel today
shows only each loaded session's context pressure (`32k / 1049k tokens`), which says
nothing about what was spent. Budgets (roadmap #10) and off-peak batches (#12) both
need this ledger first.

## 3. Current state

- **DSH records usage, sensencajo ignores it.** `assistant/message` events carry
  `data.message.source.{provider, model}`, `data.usage` and the event's `time` (epoch
  ms). `TokenUsage` counts are disjoint: `inputTokens` is uncached input,
  `cacheReadTokens` and `cacheWriteTokens` are cached input, plus `outputTokens`
  (`dsh-llm/src/types.ts:175-195`). The owner's logs show both `deepseek-account` and
  `qwen-token-plan-individual` fill `cacheReadTokens` (a test-3 coordinator log: 32
  DeepSeek calls with `cacheReadTokens` 43904 of 45057).
- **What DSH offers and why it is not enough.** The `tokenUsage` projection keeps
  exact whole-log totals per session but no split by model or time, so it can neither
  price a session that changed models nor tell peak from off-peak.
  `tokenMeter.measure` is "a reference figure, not a billing record". DSH's model
  catalog carries no prices (`ModelCatalogModel` is id, name, description, reasoning,
  badge).
- **Reading a log.** `sessionController.events({address, maxMessages, beforeSeq})`
  pages a session's durable log backward; sensencajo already uses it for the report
  re-send (`index.js::logHas`).
- **Subagents.** `subagent/start` and `subagent/end` carry `{ id, parentSessionId }`,
  the child session and its direct creator.
- **Panel.** `panelState` sends each thread's and the coordinator's context pressure;
  `client.js::Thread` shows it as `<used> / <window> tokens`.

## 4. Goals / Non-goals

**Goals**

- Tokens and cache-hit share per thread, coordinator and project, subagents included.
- Cost from the owner's prices, peak hours priced by a multiplier.
- One usage line per report, so the coordinator sees what a turn cost.

**Non-goals**

- Budgets, alerts and spend caps: roadmap #10, its own spec.
- Rework rounds, check pass rates or turn counts in the panel: the owner declined them
  for now.
- Charts or per-day history.
- Exact billing: the ledger reproduces the provider's counts, not its invoice.

## 5. Design

### 5.1 The ledger (P1)

A **root** is a thread or coordinator sensencajo records. A **tracked session** is a
root or any subagent whose `parentSessionId` is a tracked session; its usage counts
toward its root. sensencajo learns descendants from `subagent/start`.

For each tracked session, `catchUp(sessionId)` reads the log entries newer than the
session's cursor, newest page first, stopping at the cursor, and folds every
`assistant/message` with `usage` into its root's ledger:

```
usage["<provider>/<model>"][offPeak|peak] = { miss, hit, write, out, calls }
  miss  += inputTokens         hit += cacheReadTokens ?? 0
  write += cacheWriteTokens ?? 0   out += outputTokens   calls += 1
```

The period is decided by the event's time against the peak hours in force when it is
folded (default `Mon-Fri 01:00-04:00, 06:00-10:00`, UTC). Catch-up runs for every
tracked session at start, for a root at each of its `turn/end`, and for a child at its
`subagent/end`; calls for one session run one after another. A removed thread is not
caught up. Threads made before 0006 are counted from their whole log at the first
start; their earlier subagents are not, because nothing recorded them.

### 5.2 The panel (P1)

A thread or coordinator row's meta gains `<total> tokens · <p>% cached`, where total is
miss + hit + write + out and the share is hit / (miss + hit + write), rounded down. The
project head gains the same over its coordinator and every thread it still lists,
resolved and archived included. The context-pressure figure stays.

### 5.3 Prices (P2)

DSH Settings › Sensencajo gains a **Prices** group: one row per model with a model
dropdown from the live catalog, three USD prices per 1M tokens (cache hit, cache miss,
output) and a peak multiplier (default 1), plus **Peak hours (UTC)**, a text field. A
cache write is priced as a miss. With every model in a ledger priced, the panel adds
`$<cost>` to that row and to the project head; otherwise it shows tokens only and names
the unpriced models in the figure's tooltip.

### 5.4 Usage in reports (P4)

Each report gains, after the check lines, `Usage this turn: <miss> uncached, <hit>
cached, <out> out` and `, $<cost>` when priced: the root's ledger at the turn's end
minus its ledger at the turn's start, so subagents that ended during the turn count.

### 5.5 Revision after the P2 live check (2026-12-17)

The owner found that providers price time differently (DeepSeek doubles weekday
01:00–04:00 and 06:00–10:00 UTC; Model Studio discounts 22:00–08:00) and that the
inline editor wrapped badly. Each price line now carries its own hours and multiplier
(row 5); the global peak-hours field goes away. A change of hours recounts all usage
from the logs (row 11), since the buckets are split at fold time. Prices show as a list
of one-line summaries with Edit and Remove, and a dialog edits one line (row 7).

## 6. Tests

- **P1:** a fake events API with two models, peak and off-peak times, a cache-less
  usage and a subagent child: the ledger sums each bucket once; a second catch-up adds
  nothing; a removed thread is skipped; the panel shows total and cached share for a
  thread, the coordinator and the project.
- **P2:** prices edit and validate (non-negative numbers, a listed model, a valid peak
  string); cost sums per period with the multiplier; one unpriced model hides cost.
- **P4:** a report carries the turn's usage line with and without prices.
- **Live, each phase:** a ready-to-copy scratch prompt; compare one thread's figures
  with the provider's usage page or a log tally.

## 7. Rejected alternatives

- **The `tokenUsage` projection.** Exact, but one total per session: no model or time
  split to price.
- **dsh-context's prices or routes.** Undocumented internal API, list prices only.
- **Built-in DeepSeek prices.** Go stale, and model ids in code break 0001 row 7.
- **Folding every live `session/event`.** Races a backfill of the same log; one
  cursor-based catch-up path has none.

## 8. Risks

- **A plugin-level listener may not see subagent events.** P1 verifies `subagent/start`
  reaches `ctx.on`; without it, subagent usage is missing and the panel undercounts.
- **First start reads whole logs.** One pass, 50 entries a page; later catch-ups read
  only new entries.
- **Peak hours changed later do not reprice history.** Usage keeps the period it was
  folded under.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Ledger and token figures.** §5.1–5.2, rows 1–6. About 3 hours.
- **P2 — Prices and cost.** §5.3, rows 7–9. About 2 hours.
- **P3 — Per-line windows and the price dialog.** §5.5, rows 5, 7, 11. About 2 hours.
- **P4 — Usage in reports.** §5.4, row 10. About 45 minutes.
