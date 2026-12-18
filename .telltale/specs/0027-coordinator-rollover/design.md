# Spec 0027 — Coordinator rollover

- **Status:** ✅ Implemented — phases 1–2 built 2026-12-18 and checked live by the owner: the card's coordinator row shows its context, amber at Roll over at (tokens); Roll over, /sensencajo project rollover or 30 idle minutes past the threshold asks the old coordinator for a handoff while its messages are held, starts a fresh coordinator from the handoff and the project's state, hands it the held messages and archives the old session.
- **Scope:** Keeps a project's coordinator session from growing without end.
  - **Phase 1** measures it: each coordinator's context size reaches the project
    card, and a new global setting says at what size a coordinator should roll over.
  - **Phase 2** rolls it over:
    1. The old coordinator writes a short handoff in one last turn.
    2. sensencajo starts a fresh coordinator session that receives that handoff
       and the project's state from `store.json`.
    3. sensencajo archives the old session.

    A rollover starts in one of two ways: the owner asks for one (a card button,
    a slash command or a route), or the coordinator has been idle for 30 minutes
    past the threshold.

  Touches `index.js`, `client.js` and their tests. Contract changes:
  - `store.json` projects gain `coordinatorContext`, `rollover` and
    `previousCoordinators`; the defaults gain `rolloverTokens`.
  - `/sensencajo/state` gains each coordinator's `context` and the project's
    `rollover`.
  - A new owner-only route, `POST /sensencajo/project/rollover`.
  - The slash command gains `project rollover`.
  - A new message kind, `sensencajo-rollover`.

  It does not change threads, the coordinator's protocol, or DSH's compaction. It
  adds no event types (0001 row 2) and no new thread wake (0002 row 2).
- **Related:** 0002 (the coordinator, one report per thread turn), 0010 (workspaces;
  sensencajo archives single sessions only), 0013 (the coordinator's pin), 0015
  (pending reports and their re-send), 0018 (archiving sessions), 0026 (the pre-step
  gate and `project.held`, which this reuses), 0011 (memory reaches every coordinator
  session). Prior art: another harness's checkpoint writer and observation masking
  (the owner's notes, 2026-12-17), weighed in §7.

---

## 1. Summary

A project's coordinator is one DSH session that lives as long as the project, and
every message it has read stays in its context. Phase 1 shows its size on the
project card (`context 139K`), amber once it passes a threshold, 150K by default.

Phase 2 adds a **rollover**. sensencajo asks the old coordinator for a handoff in one
last turn, starts a fresh coordinator with that handoff and the project's state, and
archives the old session. Threads, reports, reviews owed, queued starts and memory all
carry over. The fresh session starts near 35K tokens again.

The owner can roll a coordinator over at any time. sensencajo also does it on its own
once the coordinator has been idle for 30 minutes past the threshold, so a rollover
never lands in the middle of a conversation.

## 2. Motivation

The test-3 coordinator (`session-46db4c50-…`) ran 185 model calls in about 34 hours,
2026-12-16 to 2026-12-18. Its context grew from 32,094 tokens on the first call to
138,885 on the last, and it never compacted. Its log holds:

| What | Characters |
|---|---:|
| reasoning from earlier turns | 155,557 |
| user messages: owner 17,106, thread reports 24,236, DSH's skill catalog and time notes 17,718, the rest 7,980 | 67,040 |
| tool results | 62,551 |
| assistant text | 52,394 |
| tool calls | 35,697 |

About 99% of each call is read from the prompt cache, so a call is cheap per token.
But every call reads the whole history again, and that cost grows with the history.

A long history also costs quality. The model plans against threads long since
archived, reports already acted on, and its own reasoning about both.

DSH will not compact it any time soon:
- The coordinator runs on `qwen-token-plan-individual/qwen4-max`, with a
  1,000,000-token window (`~/.dsh/profiles/web/cordis.patch.yml:80`).
- DSH's basic compaction starts at 80% of the window (`DEFAULT_THRESHOLD_RATIO = 0.8`,
  `dsh-compaction-basic/src/config.ts:20`).

Everything the next coordinator needs is already on disk, except what lived only in
the conversation:
- The project's threads, their contracts, last reports, reviews owed and queued starts
  are in `store.json`.
- Its lasting facts are in its memory file (0011).
- Its specs are files.

## 3. Current state

- **Creating a coordinator.** `createCoordinator(caller, { id, options })`
  (`index.js:1179`):
  - It refuses a project that already has one.
  - It records `project.coordinatorSessionId` before its first await.
  - It creates the agent in the project's home with the stored
    `coordinatorDefaults` (preset, provider, model, effort).
  - It joins the project's workspace (`joinWorkspace`) and pins the session
    (`pinCoordinator`).
  - It sends `coordinatorBrief(project)` (`index.js:76`) as the first message.

  On `agent/created`, the coordinator gets its tools and its protocol section, and
  memory through 0011, because `coordinatedProject(agent.id)` matches.
- **Where messages to the coordinator go.**
  - `deliverReport` (`index.js:1953`) and `tellCoordinator` resolve
    `project.coordinatorSessionId` each time they send.
  - A report is stored as `thread.pendingReport` before it is sent. `resendReports`
    (`index.js:1965`) sends at start any report a crash left pending.
- **Usage.** `rootOwner(sessionId)` (`index.js:2006`) maps a session's log to a
  ledger: a thread's own, or `project.coordinatorUsage` when the session is
  `project.coordinatorSessionId`. Calls of a session that is no longer the
  coordinator would not be counted.
- **Holding messages.** 0026's `agent/pre-step` listener rejects a paused project's
  steps and appends each step's `messages` to `project.held` as
  `{ sessionId, message }`. `resumeProject` delivers them in order.
- **Archiving one session.** `workspaceRegistry.archiveSession(sessionId)` archives
  one session. Without `stopActivity`, it refuses an active one
  (`WorkspaceActiveSessionError`). Archiving drops the session's pin. sensencajo
  already archives single sessions (0018, `index.js:869`), and never archives a whole
  workspace (0010 row 1).
- **Threads under an archived coordinator.**
  - A thread session's header carries `parentSession` set to the coordinator that
    spawned it, and no `origin`.
  - DSH's archive admission rejects steps only beneath an archived ancestor found
    through `origin: 'subagent'` headers (`dsh-subagent/src/archive-admission.ts:50-72`).
  - So archiving an old coordinator does not stop its threads.
- **The minute check.** A minute timer, `ctx.effect` in `index.js`, runs the queue of
  0025.
- **Running subagents.** `runningChildren(sessionId)` (`index.js:1922`) counts a
  session's running subagents.

## 4. Goals / Non-goals

**Goals**

- The owner sees how large each coordinator's context is.
- A coordinator can be replaced by a fresh session, at the owner's word or on its
  own, while nothing a thread reports or the owner asked for is lost.
- A rollover never lands in the middle of a conversation.

**Non-goals**

- **Rolling over threads.** A thread lives for one task. Its turns are capped
  (0026), and it ends when the task does.
- **Changing DSH's compaction or what DSH replays.** The replayed reasoning is the
  largest share of the coordinator's context. It belongs to DSH's adapter
  (`dsh-llm-pi-ai/src/replay.ts`), and sensencajo has no hook for it.
- **Summarising the conversation with a separate model call.** The old coordinator
  writes its own handoff on a cached prefix, which is cheaper and knows what mattered.
- **Carrying the owner's chat window over.** The owner reads the new session from the
  card's coordinator row. The old session stays readable, archived.

## 5. Design

### 5.1 Measuring (P1)

- **The figure.** `foldNew` already reads each coordinator call's `usage`. The
  newest call with usage sets `project.coordinatorContext` to
  `inputTokens + cacheReadTokens + cacheWriteTokens`.
- **The setting.** A global `rolloverTokens` sits in Settings › Sensencajo, Alerts
  group:
  - label "Roll over at (tokens)";
  - hint "Start a fresh coordinator session once its context passes this many tokens
    and it has been idle 30 minutes. 0 for never.";
  - a whole number, default 150000, 0 for off.
- **The card.** The coordinator row shows `context <n>K` (`n` rounded to the nearest
  thousand), amber at or above `rolloverTokens` when that is above 0.

### 5.2 Starting a rollover (P2)

- **By the owner:**
  - a **Roll over** button on the coordinator row;
  - `/sensencajo project rollover <projectId>`;
  - `POST /sensencajo/project/rollover { projectId }`.

  Each replies `project <id> is rolling over to a fresh coordinator`. It is refused
  for an unknown or archived project, for a project with no coordinator, for a paused
  one (`project <id> is paused; resume it first`), and while a rollover is already
  under way (`project <id> is already rolling over`).
- **On its own.** The minute check starts a rollover for a project when all of these
  hold:
  - `rolloverTokens > 0` and `coordinatorContext >= rolloverTokens`;
  - the coordinator has had no turn for 30 minutes;
  - it has no running subagents;
  - the project is not paused, not archived and not already rolling over.

  sensencajo keeps "no turn since" in memory, as the time of the coordinator's last
  `turn/end`. A restart counts from start-up.

### 5.3 The handoff (P2)

- **The record.** `project.rollover = { from: <old id>, startedAt, by: 'owner' | 'auto' }`
  is saved before anything is sent.
- **The request.** The old coordinator gets this message, kind `sensencajo-rollover`:
  ```
  sensencajo is moving project <name> to a fresh coordinator session: this one has grown to <n>K tokens. Write a handoff for your successor and end your turn; call no tools.
  In under 400 words: what the owner decided or asked that no spec, memory line or thread task holds yet; what you are waiting on, and from whom; what you meant to do next.
  Leave out what the project state shows: threads, their reports, reviews owed, queued starts, budget.
  ```
- **The handoff** is the last non-empty assistant text of that turn, cut at 4,000
  characters.
- **When it fails,** the rollover goes on without a handoff. The successor then reads
  `(the previous coordinator wrote no handoff)`. That happens when:
  - the turn ends with no text, or with an error;
  - the turn has not ended 10 minutes after the request.

### 5.4 Nothing lost meanwhile (P2)

From the request until the switch, the pre-step gate of 0026 also covers the old
coordinator:
- the message of kind `sensencajo-rollover` enters its step;
- every other message entering a step of the old coordinator is appended to
  `project.held`, and the step goes on with the rest. Such messages are reports,
  budget notes, subagent results and the owner's own typing.
- A step left with no message is rejected, as in a pause.

### 5.5 The switch (P2)

1. **Create the successor** as `createCoordinator` would: same defaults, home,
   workspace and pin.
2. **Point the project at it.** `project.coordinatorSessionId` becomes the new id, and
   the old id is appended to `project.previousCoordinators`. `rootOwner` maps the
   previous ids to `project.coordinatorUsage` too, so their last calls are still
   counted. `coordinatorContext` is cleared until the new session's first call.
3. **Brief it.** Its first message, instead of `coordinatorBrief`, is:
   ```
   You take over as coordinator of the sensencajo project <name> (id <id>) from session <old id>, which grew to <n>K tokens and was archived; the owner can still read it.

   Its handoff:
   <handoff>

   Project state now:
   <state>

   Reply in one line that you are ready, then wait for the owner or a report.
   ```
   `<state>` holds one line per thread not removed or archived:
   `- <branch> (<session id>): <state>, last report <status> on turn <n>[, review owed][, check failed]`.
   It then holds one line per queued start, as the card words it (0025 row 9), and
   the budget lines of the card (0019 row 4) when the project has a budget. It ends
   with `(no open threads)` when there are none.
4. **Deliver what was held.** The messages held for the old coordinator go to the new
   one, in order, after its brief. Messages held for other sessions stay where they
   were.
5. **Archive the old session** with `archiveSession(<old id>)`. If DSH refuses it as
   active, the minute check tries again. Without the workspace registry, it is left as
   it is.
6. **Clear the record.** `project.rollover` is deleted, and `stats.rollovers` grows by
   one.

### 5.6 Failure and restart (P2)

- **The successor cannot be created.** The project keeps its old coordinator. Held
  messages go back to it, in order. `project.rollover` is cleared. The owner's request
  replies with the error. An automatic attempt logs it, and is not retried until the
  coordinator has taken another turn.
- **A restart during a rollover.** The rollover goes on from `project.rollover`:
  - if the handoff turn is still open after 10 minutes, or its text was lost, it goes
    on without a handoff;
  - a successor already recorded as `coordinatorSessionId` is not created twice.
- **Pause.** No rollover starts while a project is paused. Pausing during a rollover
  is refused with `project <id> is rolling over; pause it when that is done`.

### 5.7 The card (P2)

- While `rollover` is set, the coordinator row shows `Rolling over…`, and **Roll over**
  is hidden.
- After the switch, the row links to the new session.

## 6. Tests

- **coordinator.test.js, P1:** a coordinator's `assistant/message` usage sets
  `coordinatorContext`, and the state carries it. `rolloverTokens` takes a whole number
  of 0 or more and refuses anything else.
- **client.test.js, P1:** the coordinator row shows `context 139K`, amber at the
  threshold. The Alerts field reads and sends `rolloverTokens` as a number.
- **coordinator.test.js, P2:**
  - The owner's rollover sends the request, holds a report that arrives meanwhile, and
    takes the handoff from the turn's text.
  - It creates the successor with the brief and state lines.
  - The successor gets the held report after the brief.
  - The old session is archived, and its later calls still count in `coordinatorUsage`.
  - The refusals: unknown, archived, paused, already rolling over, no coordinator.
  - With fake timers: the automatic rollover waits for 30 idle minutes and running
    subagents, and goes on without a handoff after 10 minutes.
  - A failed create keeps the old coordinator and gives it its held messages.
  - A restart in the middle finishes the rollover.
- **Not tested here:** how good the handoff is, and how DSH's sidebar shows threads
  under an archived coordinator. The P2 live check covers both.

## 7. Out of scope

- **Observation masking** (another harness's §7.1: older tool outputs replaced by
  stubs). Tool results are about 13% of the coordinator's context, and each masking
  batch breaks the prompt cache once. A rollover resets all of it.
- **A lower DSH compaction threshold** for qwen4-max. It is a host setting that would
  also compact the owner's own qwen4-max sessions, and its summaries are written
  without the coordinator's sense of what matters. The owner can still set it.
- **Stripping replayed reasoning.** It is DSH's (§4). Raising it upstream is the
  owner's call.
- **A rollover counter on the card.** `stats.rollovers` is kept. Showing it waits
  until it proves useful.

## 8. Risks

- **The handoff misses something.** What the owner said only in chat and the
  coordinator left out is lost to the successor. The old session stays readable, and
  memory and specs hold what was meant to last.
- **The owner's DSH window shows the old session.** After a rollover the owner must
  open the new one from the card. The handoff request is visible in the old session
  and says why.
- **DSH may nest threads under their parent in its sidebar.** If archiving a
  coordinator hides the threads it spawned, the P2 live check finds it.
  - Fallback: leave the old session unarchived and unpinned.
- **A held message's shape is DSH's.** This is as in 0026: a DSH upgrade during a
  rollover could make one unreadable. It is logged, and the rest are delivered.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Context on the card.** §5.1, rows 1–3. About 1 hour. Live check: open the
  card and see test-3's coordinator at about 140K, amber once Roll over at is set
  below that.
- **P2 — Rollover.** §5.2–5.7, rows 4–17. About a day. Live check:
  1. Press **Roll over** on test-3.
  2. See the old coordinator write its handoff, and see the new session start with the
     handoff and the state.
  3. Confirm the old session is archived, and that a scratch thread spawned before the
     rollover still reports, to the new coordinator.
  4. Set Roll over at to 1000 and leave the coordinator idle for 30 minutes, to see the
     automatic rollover.
