# Spec 0026 — Caps and a project pause

- **Status:** ✅ Implemented — phases 1–2 built 2026-12-18 and checked live by the owner: Pause on a project card (or /sensencajo project pause) stops the project's running turns, holds every message to its coordinator, threads and their subagents, and refuses new threads and queued starts; Resume tells the coordinator which turns the pause stopped, then delivers the held messages; a thread's turn, or its subagent's, stops after Steps per turn model calls (default 100) and reports with a Stopped line; a project's Threads per day refuses the coordinator's spawns past the cap and warns the owner's; Pause when a budget is reached pauses the project at its daily or weekly budget.
- **Scope:** Adds a way to stop a project's spending, plus limits that stop a
  thread's spending without the owner being there. Phase 1 adds a per-project
  **Pause** and **Resume**:
  - Pause stops every running turn of the project's coordinator, threads and their
    subagents.
  - While paused, no model call runs in any of those sessions, whatever wakes them.
    Each message that would have started a step is held, and Resume delivers it.
  - Spawns are refused and queued starts wait.

  Phase 2 adds three limits: a **steps-per-turn cap** on threads, a **threads-per-day
  cap** per project, and an opt-in **pause when a budget is reached**. Touches
  `index.js`, `store.js`, `client.js` and their tests. Contract changes:
  `store.json` projects gain `pausedAt`, `pauseReason`, `pauseStopped`, `held`,
  `maxThreadsPerDay` and `pauseAtBudget`; the defaults gain `maxStepsPerTurn`; `/sensencajo/state` gains each
  project's pause; a new owner-only route `POST /sensencajo/project/pause`; the slash
  command gains `project pause|resume`; a report can carry a `Stopped:` line. No new
  event types (0001 row 2), no new thread wake (0002 row 2), no model text to the
  shell (0016 row 1).
- **Related:** 0019 (budgets, `alertBudgets`, the runaway alert, refusing
  spawns), 0025 (queued starts, which now run while the owner sleeps), 0024
  (`subagentRootOf`), 0015 (reports and their re-send),
  `research_notes/Sensencajo orchestration and cost/third_party_plugins.md`
  (dsh-projects' `maxThreadsPerDay`, `maxStepsPerThread` and project pause).

---

## 1. Summary

The project card gets a **Pause** button. Pressing it stops every turn the project
has running and keeps its sessions from making any model call until **Resume**.
Messages that arrive meanwhile are held: reports, follow-ups, subagent results, and
the owner's own messages. Resume delivers them, after a note to the coordinator that
says which turns the pause stopped. Phase 2 adds three limits:

- A thread turn that reaches 100 model calls is stopped and reported, so the
  coordinator checks in before it goes on.
- A project can cap how many threads it starts in a day.
- A project can choose to pause itself when its daily or weekly budget is reached.

## 2. Motivation

Since 0025, threads start at 22:00 while the owner sleeps. Once a thread is running,
nothing in sensencajo stops it:

- **The budget only refuses new spawns.** 0019 is explicit: "Stopping running
  threads or the coordinator at the cap" is out of scope. A turn already running keeps
  spending past the cap, and the coordinator keeps answering its reports.
- **The runaway alert only tells the coordinator, once.** A thread that spends past
  `runawayUsd` without reporting earns one message (0019 row 8). If the coordinator is
  itself the loop, or does nothing, the spend goes on.
- **The owner's only stop is Archive.** Archive ends a thread and removes its
  worktree. Stopping a whole project means archiving each thread and the
  coordinator, and there is no continuing afterwards.

A turn can run long. Across the 269 turns in the owner's DSH logs (72 sessions,
2026-12-18), the median turn makes 2 model calls, p95 22, p99 44 and the longest 66.
Those are supervised turns. Nothing bounds an unsupervised one.

dsh-projects, the closest prior art, has a project pause, `maxThreadsPerDay` and
`maxStepsPerThread`. The owner's live dsh-projects project sets them to 20 threads
per day and 60 steps per thread (research note above, "Budgets").

## 3. Current state

- **Agents of a project.** A project's sessions are its coordinator
  (`project.coordinatorSessionId`), its threads (`store.data.threads`, by
  `projectId`), and their subagents. `subagentRootOf(agent)` (`index.js:1573`) walks a
  subagent's headers up to the thread or coordinator it belongs to.
- **Turn events.** `ctx.on('session/event')` (`index.js:1634`) already sees each
  thread's `turn/start`, `assistant/message` and `turn/end`. `turn/end` calls
  `wake(...)` (`index.js:1724`), which reports the turn to the coordinator with
  `reason="<turn end kind>"` in its opening tag.
- **Spawns.** `spawnThread` (`index.js:996`) runs `checkOpenThreads` (5 open threads by
  default, 8 at most), and on the spawn tool also `checkBudgets` (`index.js:2085`). The
  owner's spawns are warned instead (`budgetWarning`).
- **Budgets.** `alertBudgets(project)` (`index.js:1971`) runs after each fold. It tells
  the coordinator once at 80% and once at the cap, per period, and returns early
  when the coordinator is not live.
- **Queued starts.** `runQueue` (`index.js:958`) starts due entries once a minute.
- **DSH** (read 2026-12-18, under
  `~/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/`):
  - `agent.cancel(cause, { keepInbox })` (`dsh-agent/src/runtime-types.ts:44-51`,
    `dsh-agent-loop/src/agent.ts:189-199`) stops the current turn and returns at
    once.
    - The turn ends `turn/end { reason: { kind: 'aborted' } }`.
    - Text already streamed is kept, and pending tool calls get results.
    - The agent goes back to `idle`, and a later `followup()` continues the
      conversation.
    - On an idle agent, `cancel` does nothing.
    - DSH's own stop button calls the same method with `keepInbox: true`
      (`dsh-api-session-controller/src/index.ts:333-336`).
  - **There is no built-in step limit:** no `maxSteps` or `maxTurns` anywhere.
  - **`agent/pre-step` is a waterfall** that runs before every model call
    (`runtime-types.ts:340-347`; its payload carries `agent`, `messages`, `turn` and
    `step`).
    - Returning `{ kind: 'reject' }` ends the turn as `blocked` with no model call
      (`agent.ts:336-338`).
    - A message the rejected step had claimed "ends here: it is neither discarded nor
      re-emitted" (`runtime-types.ts:320-322`).
    - DSH itself rejects steps this way for sessions under an archived ancestor
      (`dsh-subagent/src/archive-admission.ts:51-56`).
  - **Stopping a parent does not stop its subagents.** A child that finishes while
    its parent is idle wakes the parent with a follow-up (`dsh-subagent/src/manager.ts:1337`).

## 4. Goals / Non-goals

**Goals**

- One action stops all of a project's model spend at once, and a second continues it
  with nothing lost.
- A thread cannot run an unbounded number of model calls in one turn without the
  coordinator hearing about it.
- A project can bound its threads per day, and can stop itself at its budget.

**Non-goals**

- **A global pause across projects.** Pausing each project covers it. A "Pause
  all" button is one loop, worth adding when the owner runs several projects at once.
- **Killing background jobs or deleting schedules.** A job spends no model tokens.
  A scheduled wake of a paused session is stopped by the pre-step gate like any other
  wake.
- **A per-thread lifetime step cap**, as dsh-projects has. A long legitimate thread
  would hit it. A per-turn cap makes the coordinator check in, and the thread goes on.
- **A step cap for the coordinator.** Its turns are the owner's conversation and are
  short when it is woken by reports. Pause covers a coordinator that loops.
- **Caps in tokens.** 0019 budgets in USD; this spec keeps that.

## 5. Design

### 5.1 Pausing (P1)

- **Store.** `project.pausedAt` holds an ISO time and `project.pauseReason` is
  `'owner'` (P1). Both are absent while the project runs, and both are kept across
  restarts.
- **Pause** sets them, then calls
  `agent.cancel({ kind: 'hook', reason: 'sensencajo: project <id> paused' }, { keepInbox: true })`
  on every live agent of the project: its coordinator, its threads not removed, and
  any agent whose `subagentRootOf` is one of those. An agent that throws is logged,
  and the rest are still stopped.
- **The reply** is `project <id> paused; <n> turns stopped`, where `n` counts the
  agents that were running.

### 5.2 The gate (P1)

- **Rejecting steps.** One `ctx.on('agent/pre-step', ...)` listener at plugin scope
  takes each step's agent and finds its project: the agent is a coordinator, or a
  thread, or `subagentRootOf` leads to one of those. While that project is paused,
  the listener returns `{ kind: 'reject' }`.
- **Holding messages.** Before rejecting, it appends each of the step's
  `messages` to `project.held` as `{ sessionId, message }`, in order, and saves the
  store. A held message is therefore never lost, even though DSH ends it at the
  rejected step.
- **What it covers.** Whatever wakes a paused session gets no model call: a report,
  a subagent's result, a scheduled task, a budget message, the owner typing to the
  coordinator.
- **Agents outside any project** go to `next()` untouched.

### 5.3 What else waits (P1)

- **Spawns.** Every spawn of a paused project is refused, the owner's included, with
  `project <id> is paused; resume it first`. The refusal comes before the
  open-thread and budget checks.
- **Queued starts.** The minute check skips a paused project's queued starts. After
  Resume it plans each one again, as it does every minute (0025 row 5).
- **Reports.** A stopped thread turn still ends, and `wake` still builds its report
  (`reason="aborted"`). Its follow-up to the coordinator is held by the gate like any
  other message.

### 5.4 Resuming (P1)

Resume runs in this order:

1. Clear `pausedAt` and `pauseReason`, and take `project.held`.
2. Send the coordinator one message through `tellCoordinator(project, text, 'pause')`:
   `The owner resumed project <name>, paused <HH:MM> to <HH:MM> UTC (<reason>). Turns the pause stopped: <thread branches, comma-separated, and "yours" when the coordinator's own turn was stopped, or none>. Held messages follow; a stopped thread continues only when you message it.`
   To list the stopped turns, Pause records them in `project.pauseStopped` as
   session ids.
3. Follow up each held message to its session, in order, through
   `sessionController.resolveAgent(sessionId)`. One that fails is logged, and the
   rest are still sent.

The reply is `project <id> resumed; <n> held messages delivered`. Resuming a project
that is not paused is refused with `project <id> is not paused`.

### 5.5 Where the owner pauses (P1)

- **Card.** The project card's head line gets a **Pause** button, text label "Pause",
  beside New thread. While the project is paused, the button reads **Resume**, and
  New thread is hidden. A caption `Paused since <HH:MM> UTC` follows the thread
  summary, marked for attention, with `(<reason>)` when the reason is not `owner`.
- **Route.** `POST /sensencajo/project/pause { projectId, paused }` is owner-only;
  `paused` is a boolean.
- **Slash command.** `/sensencajo project pause <id>` and
  `/sensencajo project resume <id>`.
- **State.** `/sensencajo/state` carries `pausedAt` and `pauseReason` on each paused
  project.
- **Archive and remove.** Archiving or removing a paused project clears its pause and
  drops `held`: an archived session runs nothing anyway.

### 5.6 Steps per turn (P2)

- **The setting.** A global `maxStepsPerTurn` in Settings › Sensencajo, in the Alerts
  group:
  - label "Steps per turn";
  - hint "Stop a thread's turn after this many model calls; it goes on when its
    coordinator messages it. 0 for no limit.";
  - a whole number, default 100 (above the longest of the owner's 269 logged turns),
    0 for off.
- **The cap.** The pre-step listener rejects step `maxStepsPerTurn + 1` of a thread
  or of a thread's subagent, counting each agent's own turn. The coordinator and its
  subagents are not capped.
- **The report.** A thread turn stopped at the cap reports as usual. Its report gets
  the line `Stopped: the step cap of <N> model calls in one turn` right after the
  opening tag, and the project counts it in `stats.stepCaps`.
- **The coordinator's protocol** gains one line after the runaway rule:
  `- A report stopped at the step cap: ask the thread where it stands with sensencajo_message_thread before anything else; it goes on from your message with a fresh count.`

### 5.7 Threads per day (P2)

- **The setting.** `project.maxThreadsPerDay` is a whole number ≥ 1, absent for no
  cap. It sits in the project Settings dialog's Budget group, labelled "Threads per
  day".
- **The count.** Threads of the project created today, on the owner's local day as
  0019 counts it, removed ones included.
- **At the cap,** following 0019 rows 5 and 6:
  - The coordinator's spawn is refused with `project <id> has started <n> threads today, its cap of <cap>; new threads wait until tomorrow or until the owner raises it`.
  - The owner's spawn goes ahead with the warning `over the daily thread cap: <n> of <cap>`.
  - A queued start is checked when it starts. The coordinator's refused one reaches
    it through 0025's failed-start message.

### 5.8 Pause at budget (P2)

- **The setting.** `project.pauseAtBudget` is a boolean, default off: a checkbox
  "Pause when a budget is reached" in the project Settings Budget group.
- **The pause.** After each fold, a project with it on whose daily or weekly spend
  has reached its budget is paused as in §5.1. The reason is `daily budget` or
  `weekly budget`. This runs whether or not the coordinator is live.
- **Resuming.** The project stays paused until the owner resumes it, even after
  the day or week rolls over. A project resumed while still over its budget is
  paused again at its next fold.

## 6. Tests

- **coordinator.test.js, P1:**
  - Pause cancels the running coordinator, threads and a thread's subagent with
    `keepInbox: true`, and replies with the count.
  - While paused, the pre-step listener rejects a step and holds its messages, in
    order, across a restart.
  - Spawns are refused, the owner's too, and a queued start does not run while paused.
  - Resume sends the note first, then the held messages in order, and clears the
    pause.
  - Resuming a running project is refused.
  - The route and the slash command work, and remove drops held messages.
- **client.test.js, P1:** Pause and Resume on the card post `{ projectId, paused }`; the
  caption shows; New thread is hidden while paused.
- **coordinator.test.js, P2:**
  - Step 101 of a thread is rejected, and its subagent is capped per its own turn,
    while the coordinator is not.
  - The report carries the `Stopped:` line and the counter grows.
  - The threads-per-day cap refuses the coordinator and warns the owner.
  - `pauseAtBudget` pauses at the cap without a live coordinator, and does nothing
    with the setting off.
- **store.test.js:** the new fields' validation (whole numbers, booleans).

## 7. Out of scope

- A global "Pause all", the coordinator's own step cap, and a lifetime step cap
  per thread (§4).
- Stopping background jobs or editing host schedules.
- A pause the coordinator can set or lift: pausing is the owner's act.
- Notifications outside DSH when a project pauses itself.

## 8. Risks

- **The gate runs before every model call on the host.** The lookup is a store read
  plus, for subagents, a walk of a few session headers. Cheap, but it runs on every
  step of every session.
- **A step rejected at the cap can drop a mid-turn message.** A message claimed by
  the step the cap rejects ends there, as DSH documents. Pause holds such messages;
  the step cap does not, because resending one would start the turn again at once.
  This is rare: only a message that arrives during the 101st call is affected.
- **Cancel does not kill a running shell command.** A tool call in flight gets a
  result, but its process may run on. It spends no tokens.
- **DSH may change `agent/pre-step`.** The listener depends on the documented reject
  semantics, read on 2026-12-18.
- **Held messages persist as written.** Their shape is DSH's `UserMessage`; a DSH
  upgrade that changes it during a pause could make a held message unreadable on
  Resume. It is logged, and the rest are still sent.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Pause and Resume.** §5.1–5.5, rows 1–8. About 3 hours. Live check: start a
  scratch thread on a long task, press Pause on the card, and see its turn stop and
  nothing run. Message the coordinator, then press Resume, and see the coordinator
  get the note, the report and your message.
- **P2 — Caps.** §5.6–5.8, rows 9–12. About 2.5 hours. Live check: set Steps per turn
  to 3 and give a scratch thread a task that needs more calls, then set Threads per
  day to 1 and ask the coordinator for two threads.
