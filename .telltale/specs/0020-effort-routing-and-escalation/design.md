# Spec 0020 — Effort routing and escalation

- **Status:** ✅ Implemented — phases 1–4 built 2026-12-17 and checked live by the owner: an effort per spawn, alone or with a model; an escalation ladder in Settings; escalation of a failed thread to the next rung from its branch with a handoff, after two rework rounds; the spawn reply names the model and effort; an empty effort resolves to the model's declared default; default and per-project efforts in Settings.
- **Scope:** A reasoning effort per spawned thread, alone or with a routed model. An
  escalation ladder of model and effort rungs in Settings › Sensencajo. An `escalates`
  argument that restarts a failed thread's task in a fresh thread on the next rung,
  from the failed branch's last commit, with a handoff of what the failed thread
  reported. The coordinator protocol's rule for failed tasks changes to match. Touches
  `index.js` (spawn tool, `spawnThread`, `setDefaults`, models route, panel state,
  protocol), `store.js` (slash command parsing and usage text) and `client.js` (ladder
  group on Settings, thread row labels). Contract changes: the spawn tool and the
  slash `thread` command gain `effort` and `escalates`; the `/sensencajo/models` reply
  gains `efforts`; `store.json` gains `defaults.ladder` and thread fields `selection`,
  `rung`, `lastReport`, `escalatedFrom` and `escalatedTo`.
- **Related:** 0009 (per-spawn preset and model, rows 1–9), 0015 (coordinator protocol,
  row 2), 0016 (done gate), 0017 (closing threads), 0019 (budget cap on coordinator
  spawns, row 5), 0001 row 7 (no model ids in code, LOCKED), 0004 row 1 (sensencajo
  deletes no worktree or branch, LOCKED), research report
  `reports/Sensencajo orchestration and cost.md` §"Route by role and escalate on
  failure" and roadmap step 8.

---

## 1. Summary

The coordinator can ask for a thread at a given reasoning effort, with or without
naming a model. The owner keeps an ordered escalation ladder in Settings, such as
flash at high, then flash at max, then pro at high. When a thread still fails after
two rework rounds, the coordinator escalates it: a new thread runs the same task on
the next rung, starting from the failed branch's last commit and told what the failed
thread reported. The failed thread is resolved, and the panel links the two. Past the
last rung, the task goes to the owner.

## 2. Motivation

- **The coordinator cannot set effort.** `spawnThread` sends
  `{ provider, model, reasoningEffort: '' }` whenever a spawn names a model, and the
  spawn tool has no effort argument. So "flash at max" cannot be asked for. Effort is
  a first-order cost knob: it mostly drives output length, and flash output costs about
  200 times a cached input token (report, §"Route by role").
- **Choosing the model up front is the weakest routing.** Routers that read only the
  task hit an error floor on agentic coding. Running the cheap model first and
  escalating on a failing check cut cost by 16–33% without losing accuracy. Escalations
  run in a fresh conversation solved more tasks than those that kept the old one
  (report, §"Route by role", citing Timeout Cascades and Escalate on Failure).
- **Failed tasks stop at the owner today.** The protocol's rule "A task that failed
  twice goes to the owner, not to a new thread" (0015) sends every hard task to the
  owner, even when a stronger rung would finish it.

## 3. Current state

- **Spawn tool.** `index.js::spawnTool` offers `dir`, `task`, `preset`, `provider` and
  `model`; provider and model go together (0009 row 1). `execute` calls
  `spawnThread(caller, { projectId, dir, task, preset, provider, model, via })`.
- **Model resolution.** `spawnThread` sets
  `wanted = provider ? { provider, model, reasoningEffort: '' } : project.threadDefaults`.
  `compose` → `modelOptions` returns live getters over
  `agentDefaultModel.currentSelection()` when `wanted.model` is empty, and otherwise
  checks `{ provider, model, reasoningEffort }` with `store.js::catalogRejects`, which
  already refuses an unknown effort as `unknown reasoning effort "<e>" for <p>/<m>;
  available: <list>`. `setup` records the selection in the session with
  `agent.model.select` when a model is named.
- **Worktree.** `spawnThread` calls `worktrees.create(handle.agent, { name })`. DSH's
  `ctx.worktrees.create(agent, { name?, from?, fetch? })` accepts `from`, a revision
  resolved to a local commit, defaulting to `HEAD`; uncommitted files are not copied.
- **Thread record.** `{ projectId, dir, branch, worktree, baseCommit, task, createdAt }`,
  plus `state`, `check`, `usage`, `lastReportedTurn`, `pendingReport` as other specs
  added them. The record does not keep the thread's model. The panel reads it from the
  live agent (`panelState` → `liveFields` → `label(agent.model.current())`, which
  prints `provider/model` only).
- **Reports.** `wake` builds the report with `store.js::reportText` (task, summary,
  check verdict with output, usage line), keeps it as `pendingReport` until delivered,
  then deletes it. No copy stays on the thread.
- **Closing.** `resolveThread(sessionId)` sets `state: 'resolved'` and refuses a
  running thread (0017).
- **Slash command.** `/sensencajo thread <projectId> [dir=<dir>] [preset=<id>]
  [provider=<id> model=<id>] <task>`; no effort.
- **Global settings.** `setDefaults(changes)` checks and stores `store.data.defaults`
  (`prices`, `runawayUsd`, default models and presets). `/sensencajo/models` returns
  `[{ provider, model }]` from the catalog.
- **Protocol.** `coordinatorProtocol` holds the line "A task that failed twice goes to
  the owner, not to a new thread."

## 4. Goals / Non-goals

**Goals**

- A spawn can set the thread's reasoning effort, alone or with provider and model.
- The owner sets one ordered escalation ladder for all projects.
- An escalation starts a fresh thread on the next rung, from the failed branch, with
  a handoff, and resolves the failed thread.
- The coordinator escalates after two failed rework rounds and asks the owner past
  the last rung.

**Non-goals**

- Switching a running thread's model or effort. It forces a cold prefill of the whole
  context, and a fresh conversation escalates better.
- Choosing the first rung from the task text. That is the weak routing this replaces.
- Role presets (roadmap step 7) and per-project ladders: one global ladder until a
  project needs its own.
- Escalating the coordinator itself.
- Effort on the owner's New thread dialog. The owner has `effort=` on the slash
  command.

## 5. Design

### 5.1 Effort on a spawn (P1)

The spawn tool gains one optional property:

```js
effort: { type: 'string', description: "Reasoning effort for this thread, as the model's catalog names it. Alone, it applies to the project's thread model; with provider and model, to that model. Omit it for the model's default." }
```

`execute` refuses a non-string `effort` with `effort must be a string`; an empty string
is unset (as 0009 row 9). The resolution in `spawnThread` becomes:

- **provider and model given:** `wanted = { provider, model, reasoningEffort: effort ?? '' }`.
- **effort alone:** the project's `threadDefaults` with `reasoningEffort: effort`.
  When `threadDefaults.model` is empty, the thread follows DSH's default model. The
  spawn then reads `agentDefaultModel.currentSelection()` once and fixes its provider
  and model, so `wanted = { provider, model, reasoningEffort: effort }`.
- **neither:** as today.

`compose` checks every named selection against the catalog as today. An unknown effort
is refused before any session exists:
`sensencajo_spawn_thread model override rejected: unknown reasoning effort "<e>" for <p>/<m>; available: <list>`.

The slash command gains `effort=<id>`, alone or with `provider=<id> model=<id>`. Its
usage line reads
`/sensencajo thread <projectId> [dir=<dir>] [preset=<id>] [provider=<id> model=<id>] [effort=<id>] [escalates=<branch>] <task>`
(`escalates` lands in P3).

### 5.2 The thread's selection (P1)

At spawn the thread record gains `selection: { provider, model, reasoningEffort }`. It
holds what the thread starts on: the named or fixed selection, or
`currentSelection()` read at spawn when the thread follows the default. The panel row
label becomes `provider/model · effort` when an effort is set, else `provider/model`.
It is read from the live agent, or else from `selection`, so an unloaded thread still
shows its model.

### 5.3 The ladder (P2)

`store.data.defaults.ladder` is an ordered array of at most 6 rungs
`{ provider, model, effort }`; `effort` may be `''`, for the model's default effort.
`setDefaults` takes `ladder` as a whole list and refuses:

- not an array of such objects: `ladder must be a list of { provider, model, effort }`;
- more than 6 rungs: `ladder has at most 6 rungs`;
- a rung the catalog refuses: `ladder rung <n>: <catalog reason>`;
- the same rung twice: `ladder rung <n> repeats rung <m>`.

Settings › Sensencajo gets an **Escalation ladder** group after Alerts, with the hint
"When a thread fails, the coordinator restarts its task on the next rung. Empty:
the coordinator names the model itself." It lists one line per rung,
`<n>. provider/model · effort`, each with **Up**, **Down** and **Remove** buttons.
**Add rung** opens a dialog with the model picker the price dialog uses and an
**Effort** select built from that model's catalog efforts, plus "Default". Every
change saves the whole list. `/sensencajo/models` returns
`[{ provider, model, efforts: [<id>…] }]`.

### 5.4 Escalation (P3)

The spawn tool gains `escalates: { type: 'string', description: "Branch of a thread of
this project that failed: the new thread restarts its task on the next rung of the
owner's ladder, from that branch's last commit." }`. With it, `dir` may be left out.
The slash command takes `escalates=<branch>`. A session id is accepted as well as a
branch.

Checked before any session exists, in this order. Each refusal is a plain error:

1. Unknown or removed: `no thread <value> in project <id>`.
2. Archived: `thread <branch> is archived; only the owner can unarchive it`.
3. Running: `thread <branch> is working; escalate it once its turn ends`.
4. Another dir named: `an escalation works in <dir> of thread <branch>`.

**The rung.** Provider and model, or effort, named on the spawn win over the ladder.
Otherwise the next rung is the rung after the failed thread's `rung`. A failed thread
without a `rung` takes the first rung whose selection differs from its `selection`.
The refusals:

- empty ladder: `the escalation ladder is empty; name provider and model, or ask the owner to set it in Settings › Sensencajo`;
- no rung left: `no escalation rung after <p/m · e>; ask the owner`.

A thread started on a ladder rung, by escalation or by a spawn that named exactly that
rung, records `rung: <index>`.

**The worktree.** `worktrees.create(agent, { name, from: failed.branch })`, so the new
branch starts at the failed branch's last commit. The failed branch and worktree are
left as they are (0004 row 1).

**The handoff.** Each report `wake` sends is also kept as `thread.lastReport` (its
text). The new thread's first message is the coordinator's task, a blank line, then:

```
Escalated from thread <branch>, which ran on <p/m · e> and did not finish. Your worktree starts at its last commit; anything it left uncommitted is not here. Its last report:
<lastReport, or "It sent no report.">
```

**The failed thread.** It does not count under the open-thread cap during the spawn.
Once the new thread has started, it is resolved and records `escalatedTo: <session>`;
the new thread records `escalatedFrom: <session>`. A spawn that fails leaves the
failed thread as it was. The open-thread cap and the budget cap (0019 row 5) apply as
to any coordinator spawn. The panel row shows `escalated to <branch>` or
`escalated from <branch>` after its model.

### 5.5 The protocol (P3)

In `coordinatorProtocol`, the line "A task that failed twice goes to the owner, not to
a new thread." is replaced by:

```
- A thread still failing after two rework rounds is escalated: ${SPAWN_TOOL} with escalates set to its branch and the same goal, naming no model, so it runs on the next rung of the owner's ladder. When the spawn says no rung is left or the ladder is empty, ask the owner.
```

### 5.6 Effort defaults and the spawn reply (P4)

Added after the P3 live check (2026-12-17). It showed two gaps. The coordinator
could not tell which model an escalated thread got. A thread on its model's default
effort recorded `''`, so its first escalation could land on the same effort. The owner
also asked why threads have no default effort: spec 0007 left effort out of the
Settings UI (0007 rows 10 and 24), so every thread ran on DSH's default effort or the
model's.

- **The spawn reply** ends with ` on <provider>/<model> · <effort>`, `default` for an
  empty effort, when the thread's selection is known.
- **An empty effort is resolved.** When a thread starts on its model's default effort,
  `selection.reasoningEffort` stores the catalog's `reasoning.defaultEffort` for that
  model when it declares one (DSH: "Adapter-configured default materialized into
  requests when callers omit an effort"). When comparing a selection with a rung, an
  empty effort on either side stands for that model's declared default.
- **Default efforts in Settings.** `defaults.defaultThreadModel` and
  `defaults.defaultCoordinatorModel` gain `effort`. Settings › Sensencajo shows an
  **Effort** select after each model field: "Default", then the chosen model's catalog
  efforts. It resets to Default when the model changes, and is disabled while the model
  is "inherit", because DSH's default model carries its own effort. `setDefaults`
  checks the pair against the catalog. `project add` copies the effort with the model.
- **Efforts in a project's Settings.** The project Settings modal shows the same
  Effort select after its thread model and its coordinator model. Changing a model
  resets its effort to Default instead of clearing it unseen, and the modal posts
  `effort` and `coordinatorEffort`, which `/sensencajo/project` already accepts.

## 6. Tests

- P1: a spawn with effort alone reaches `agents.create` as the project's model at that
  effort, and as `currentSelection()`'s model when the project follows the default. A
  spawn with provider, model and effort reaches it as given. An unknown effort is
  refused with the catalog text and leaves no session. The slash command takes
  `effort=`. `selection` is stored; the panel label shows `· effort`.
- P2: `setDefaults` stores a ladder and refuses each bad shape above; the models route
  lists efforts; the Settings group adds, moves and removes rungs and posts the list.
- P3: escalation picks the next rung, the first differing rung for a thread without
  one, and an explicit model over the ladder. It refuses an empty ladder, the last
  rung, a running, archived or unknown thread, and another dir. The worktree is made
  `from` the failed branch, the first message carries the handoff with the last
  report, the failed thread is resolved and both are linked. A failed spawn leaves the
  failed thread open. The protocol line is present.

Live check (P1): ask a scratch project's coordinator to start a thread at the highest
effort its model offers, and check the thread row shows `· <effort>`. Live check (P3):
set a two-rung ladder, start a thread whose check fails, ask the coordinator to
escalate it, and check the new thread's model, its first message and the link on both
rows.

## 7. Out of scope

- Escalating automatically without the coordinator.
- A ladder per project or per role (roadmap step 7).
- Measuring escalation's effect beyond the ledger (0006) and check history (0016).

## 8. Risks

- **Uncommitted work is lost to the escalation.** DSH copies no uncommitted files. The
  thread protocol already says "Commit your work on your branch", and the handoff says
  what is missing.
- **A model leaves the catalog.** A rung on a retired model is refused when an
  escalation reaches it, with the catalog's reason, and the coordinator asks the owner.
- **Effort alone fixes the default model at spawn.** A thread started with effort alone
  on a project that follows DSH's default no longer follows later default changes.
  Threads are short-lived, so this matters little.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Effort on a spawn.** §5.1–5.2, rows 1–3. About 1.5 hours. Live check above.
- **P2 — The ladder.** §5.3, rows 4–5. About 2 hours. Live check: add, move and remove
  rungs on Settings, and see a bad rung refused.
- **P3 — Escalation and the protocol.** §5.4–5.5, rows 6–11. About 3 hours. Live check
  above.
- **P4 — Effort defaults and the spawn reply.** §5.6, rows 12–15. About 1.5 hours.
  Live check: set a default thread effort in Settings, add a scratch project, start a
  thread there, and see the effort on its row and in the spawn reply.
