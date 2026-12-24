# Spec 0035 — Compact a thread between rounds

- **Status:** ✅ Implemented — phase 1 built 2026-12-21: before the coordinator or a pull request round sends a new message to an idle thread past Compact a thread at (default 150,000 tokens), sensencajo starts DSH's compaction without waiting, and DSH holds the message until the summary is done. That never worked live, since DSH loads its compaction service inside each agent preset, out of sensencajo's reach (p0#1). Phase 2 built 2026-12-24: sensencajo runs DSH's own compact command instead, and keeps each coordinator's message until the thread has read it, so a restart loses none. Checked against DSH's own packages; not seen on a live thread yet.
- **Scope:** A thread keeps one session for its whole life, through rework, review
  answers and pull request rounds, so its context only grows. This spec has DSH
  summarize an idle thread's history before sensencajo hands it a new message, once
  its context has passed a limit the owner sets.

  It touches:
  - `index.js`: the message tool, the pull request round's delivery, a global
    setting, one stats counter.
  - `client.js`: one field in Settings › Sensencajo.
  - tests.

  Contract changes:
  - `store.json` defaults gain `threadCompactTokens`.
  - Project stats gain `compactions`.

  Not covered:
  - Compacting a thread in the middle of a turn. DSH's own automatic compaction
    does that, at 80% of the model's window.
  - DSH's compaction settings in the owner's profile.
  - Starting a fresh thread per round.
- **Related:**
  - 0027 and 0033 (coordinator rollover, the same problem for the coordinator).
  - 0005 rows 9–12 (pull request rounds).
  - 0032 (resume after a reload).
  - DSH's compaction service, `@deepseek-ai/dsh-compaction` and
    `@deepseek-ai/dsh-compaction-basic`.

---

## 1. Summary

When the coordinator, or a pull request round, sends a message to an idle thread
whose context has passed **Compact a thread at** (default 150,000 tokens),
sensencajo first asks DSH to summarize the thread's history. The message waits in
DSH's queue until the summary is done. The thread then starts the new round with
its system prompt and a short summary instead of every file and test log it has
read so far.

## 2. Motivation

The forze session logs of 2026-12-20 and 2026-12-21 (29.4 hours, 730M input
tokens) show where the tokens go:

- **Threads used 63% of all input tokens** (462M), averaging **260K tokens of
  context per model call**.
- **Context peaked at 549K.** The longest threads ran 12 or 13 turns:
  - forze-14 (`…acceedd1`): 327 calls, 105M tokens;
  - forze-6 (`…a4b47c50`): 233 calls, 77M tokens;
  - `…ecfce80a`: 208 calls, 67M tokens.
- **The context was mostly old work.** In `…ecfce80a` it was 1.04M characters of
  tool results and 0.6M of reasoning: file reads, test logs and `gh` output from
  rounds that had already ended.
- **Each new round started on top of all of it.** The coordinator sent work to
  existing threads 74 times with `sensencajo_message_thread`, against 14 spawns.

DSH compacts on its own only at 80% of the model's window
(`DEFAULT_THRESHOLD_RATIO = .8` in `dsh-compaction-basic`). The thread models have
a 1M window, so that is about 800K, and in practice it almost never happens: one
compaction in 1,774 thread calls.

A round boundary is the natural point to summarize. The thread is idle, its last
report is with the coordinator, and the new message says what to do next.

## 3. Current state

- **The message tool** (`index.js:1846`, `sensencajo_message_thread`) resolves
  the thread with `sessionController.resolveAgent(id)` and calls
  `agent.steer(message)`. The message joins the current turn if the thread is
  working, or starts a new turn if it is idle.
- **A pull request round** (`index.js` `considerRound`, 0005 rows 9–12) sends
  `roundText(...)` with `followupTo(sessionId, …)` (`index.js:874`), which calls
  `agent.followup`.
- **The context size** of a loaded session is
  `ctx.get('tokenMeter')?.contextPressure(agent.session).pressureTokens`. The
  panel already reads it this way (`index.js` `liveFields`).
- **DSH's compaction service** is offered as `compaction`. It has
  `compactNow(agent, signal, sourceCommandId?)`, which DSH's `/compact` command
  calls (`dsh-command-compact`). As documented in `dsh-cordis-host-runner`'s API
  catalog, it:
  - needs an idle agent and throws `ManualCompactionError('busy', …)` otherwise;
  - starts its idle task synchronously, before any await;
  - keeps prompts that arrive meanwhile in FIFO order and starts them only after
    the compaction settles;
  - summarizes all compactable history, keeping nothing verbatim
    (`selectCompactableRange(session, measure, 0)` in `dsh-compaction-basic`);
  - returns `null` when nothing can be compacted.
- **The coordinator has a limit; threads don't.** The coordinator rolls over past
  `rolloverTokens` (0027, 0033).

## 4. Goals / Non-goals

**Goals**

- A thread starts each new round from a context near its starting size, not from
  everything earlier rounds read.
- The coordinator's tool call does not wait for the summary.
- One setting the owner can turn off.

**Non-goals**

- **Compacting inside a turn.** A running thread needs its working context, and
  DSH's automatic compaction covers a turn that grows past the window.
- **Changing what DSH's summary keeps.** The summarizer is DSH's.

## 5. Design

### 5.1 The setting

- **Stored as:** a global setting, `threadCompactTokens`, in
  `store.data.defaults`. A whole number; default 150000; 0 means never.
- **Saved through:** `setDefaults` refuses anything else, as it does for
  `rolloverTokens`.
- **Shown:** Settings › Sensencajo, Alerts group, under **Roll over at**:
  - label: `Compact a thread at (tokens)`
  - hint: `Before an idle thread past this many tokens of context gets a new
    message, DSH summarizes its history. 0 for never.`

### 5.2 When a thread is compacted

sensencajo compacts a thread just before it hands the thread a message that will
start a new turn. All of these must hold:

1. **The sender** is the message tool, or a pull request round (0005).
2. **The thread is idle:** `ctx.agents.get(id)?.status !== 'running'` after
   `resolveAgent`.
3. **It is past the limit:** `threadCompactTokens > 0`, and the meter's
   `pressureTokens` for its session is at least `threadCompactTokens`. A missing
   meter, or a value that isn't finite, means no compaction.
4. **The service exists:** `ctx.get('compaction')?.compactNow` is a function.

These never compact:
- a message that joins a running turn;
- the done gate's steer (0016);
- the reload resume (0032);
- a coordinator.

### 5.3 How

1. Call `compaction.compactNow(agent, AbortSignal.timeout(180000))` and keep the
   promise, without awaiting it.
2. Deliver the message as today, with `steer` or `followup`. DSH holds it until
   the compaction settles, then starts the turn.
3. Put one line before the message's text:
   `Your earlier work in this session was summarized to save context; read files
   again before you edit them.`
4. The message tool returns
   `message sent to thread {id}; its context ({k} tokens) is being summarized first`,
   where `{k}` is `kTokens(pressureTokens)`.
5. When the promise settles:
   - **fulfilled with a result:** count `compactions` for the project.
   - **`null`:** nothing to do.
   - **rejected:** log
     `sensencajo: thread {id} not compacted, its message was delivered as it is: {error}`.
   The message is delivered either way.

If `compactNow` throws synchronously, the same warning is logged and the message
goes on.

## 6. Tests

`test/coordinator.test.js`, with a fake `compaction` service and a fake token meter:

1. **Compaction runs first.** An idle thread at 160K with the default limit gets
   `compactNow` called before `steer`. The message carries the line, and the tool
   returns the text in §5.3.
2. **No compaction below the limit.** The same thread at 140K is not compacted.
3. **No compaction for a running thread** at 160K.
4. **The limit can be turned off.** At 0, nothing is compacted.
5. **A failure still delivers.** A rejected `compactNow` logs the warning and the
   message is still delivered.
6. **The counter.** `stats.compactions` counts a fulfilled, non-null result only.
7. **Pull request rounds.** A round's followup to a thread over the limit
   compacts first.
8. **The setting.** `setDefaults` accepts 0 and 200000, and refuses -1 and 1.5.

`test/client.test.js`: the field shows the stored value and sends a whole number.

Not tested: what DSH's summary contains. That is DSH's.

## 7. Out of scope

- **A fresh thread per round,** with a handoff, as the coordinator's rollover
  does. A thread's worktree and branch carry the code. Only the conversation needs
  to shrink, and compaction shrinks it without a new session.
- **DSH profile settings** (`modelPolicies` with `thresholdRatio`) for automatic
  compaction inside a turn. That is the owner's profile, not sensencajo.
- **Compacting the coordinator.** It rolls over instead (0027).

## 8. Risks

- **The summary drops a detail the thread needed.** The added line tells it to
  read files again. Its contract and the coordinator's message carry the task.
  Accepted.
- **Compacting costs one summarizer call** of the thread's own size. That is
  about one model call against the dozens the round would have made at full size.
  Accepted.
- **A second message while compacting.** DSH queues it in FIFO order after the
  first (§3). Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Compaction before a new round.** All of §5, rows 1–7.
- **P2 — Through DSH's compact command.** Rows 2, 3, 5, 6, 8 and 10 as amended on
  2026-12-24; they replace §5.3's call to `compactNow` and §6's fake service. Waits
  on P1. Live check: a message to an idle forze thread past the limit answers with
  "is being summarized first".
