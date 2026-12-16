# Spec 0015 — Coordinator protocol

- **Status:** ✅ Implemented — phases 1–3 built 2026-12-16 and checked live by the owner: coordinators and threads carry written protocols as system prompt sections; every thread turn ends with a report block whose status reaches the coordinator; coordinators message their threads with sensencajo_message_thread; a project refuses a thread past maxOpenThreads (default 5); mid-task turns no longer wake the coordinator, and a report lost to a crash is re-sent once.
- **Scope:** How a project's coordinator and its threads work together, as standing
  instructions and a few host mechanisms. Per-agent system prompt sections tell the
  coordinator its protocol (spec first, read/write split, task shape, review and
  rework, what never to do) and tell each thread its duties and a fixed report block
  that ends every turn. sensencajo reads that block's `Status:` line into the
  `<thread-report>` envelope. A coordinator-only tool, `sensencajo_message_thread`,
  sends rework and answers to the project's own threads. A cap on open threads per
  project refuses spawns past it. Reports are held while a thread is mid-task, and a
  report lost to a crash is re-sent at start without ever arriving twice. Touches
  `index.js` (`equip`, the report path, `spawnThread`, a new tool), `store.js` (status
  parsing, the envelope) and `client.js` (the open-thread count on a project card).
  Contract changes: the envelope gains a `status` attribute; one new model tool;
  one new Config field. Not covered: the done gate (0016), the usage ledger and
  budgets (0006), role presets and per-spawn effort, best-of-N and swarms.
- **Related:** 0002 (coordinator: rows 1–2 LOCKED, rows 3, 4, 8, 12, 15), 0010 row 18
  (the brief), 0013 (project home), 0016 (done gate, which reads the status this spec
  adds), [the research report](../../../reports/Sensencajo%20orchestration%20and%20cost.md)
  §"Threads write, subagents read", §"Where the report channel leaks", §"Specs, tests
  and a fresh reviewer", and roadmap ranks 2, 3, 4 and 9.

---

## 1. Summary

The coordinator gets a written protocol and the threads a written duty, both as
system prompt sections on their own agents, so existing sessions pick them up at
their next step. Every thread turn ends with five fixed lines; sensencajo reads the
status from them, holds the report while the thread is still mid-task, and otherwise
wakes the coordinator with `status="…"` in the envelope. The coordinator answers or
sends rework to a thread through `sensencajo_message_thread`, keeping the thread's
warm cache instead of spawning a new one. A project refuses a new thread past
`maxOpenThreads` (default 5). A report a crash lost is re-sent once at start.

## 2. Motivation

The owner works as a team lead of agents and does not read diffs; quality has to
come from specs, tests and fresh reviewers, and the coordinator is the agent that
must apply them. Today it knows none of it.

- **No protocol.** The coordinator's only instructions are the six-sentence brief
  (`index.js::coordinatorBrief`, 0010 row 18) and its tools' descriptions. Nothing tells
  it to write a spec before spawning writers, to keep read-only work in subagents, to
  give a thread a definition of done, to review with a fresh reader, or never to push.
  MAST traces about 44% of multi-agent failures to specification and design, and
  6.8% to not asking for clarification (research report, §"Specs, tests and a fresh
  reviewer").
- **Threads know nothing of their role.** A thread receives its task as a plain user
  message (`index.js::spawnThread`, `userMessage(task, 'user')`) and the project memory.
  Its report to the coordinator is whatever its last assistant text happened to be.
- **No way back to a thread.** The coordinator has only `sensencajo_spawn_thread` and
  `sensencajo_memory_append` (`index.js::spawnTool`, `memoryTool`). Rework means a new
  thread with a cold cache; an answer to a thread's question has no path at all.
  `session_send_message` is off in the Web bundle.
- **Mid-task reports.** A thread that delegates to subagents ends its turn while they
  run; that pause wakes the coordinator (`index.js::wake`) for a report with nothing
  in it, and DSH wakes the thread again when the children settle, producing a second
  report. Turn count, not observation size, explains most coding-agent cost.
- **Lost reports.** `wake` records `lastReportedTurn` on disk before it resolves the
  coordinator (0002 row 2, LOCKED): a crash in between loses the report for good.
- **No span limit.** Nothing stops a coordinator from starting twenty threads whose
  reports all land in its one context.

## 3. Current state

- `index.js::coordinatorBrief(project)` is sent once, as the coordinator's first user
  message, by `createCoordinator` (0010 row 18, 0002 row 15).
- `index.js::equip(agent)` runs on `agent/created`. For a coordinator it registers
  `spawnTool` and `memoryTool` on `agent.ctx.tools` inside one `agent.ctx.effect`; for a
  thread it calls `agent.ctx.tools.restrict({ deny: ['session_send_message'] })`
  (0002 row 12). No prompt section is registered anywhere.
- `index.js` `session/event` listener: `assistant/message` keeps the turn's last
  non-empty text in `lastText`; `turn/end` calls `wake(sessionId, thread, data,
  summary)`.
- `index.js::wake` skips a project with no or an archived coordinator, returns when
  `turn <= thread.lastReportedTurn`, records and flushes `lastReportedTurn`, then
  `sessionController.resolveAgent(coordinatorSessionId)` and
  `agent.followup(userMessage(reportText(...), 'sensencajo-report'))`.
- `store.js::reportText(report, summary, max)` builds `<thread-report session project
  turn reason dir branch>`, then `Task:` and the cut summary (0002 rows 3, 11).
- `index.js::userMessage(text, kind)` builds `{ id: randomUUID(), role: 'user', content,
  source: { kind } }`.
- Thread state for the panel (`index.js::panelState`): archived from
  `workspaceRegistry.archivedSessionIds`, `resolved` from the record, otherwise
  `working` or `idle` from `ctx.agents.get(id)?.status`. Nothing counts open threads.

DSH facts this design relies on (all under
`~/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/`):

- A section registered through `agent.ctx` reaches only that agent; a session receives
  only new or changed system text, so adding a section to a live coordinator appends
  one system update at its next step (`dsh-system-prompt/README.md:12, 28`). Orders are
  numbers; DSH allocates its own (`dsh-system-prompt/src/index.ts:191-226`), and none is
  reserved for plugins: 9500 sits after `DELIVERABLE_FILE_REFERENCES` (9000) and before
  `STRUCTURED_OUTPUT` (9900).
- `followup` queues for the next turn, `steer` for the next step and wakes an idle
  agent, `inject` never wakes (`dsh-agent-loop/src/agent.ts:177-187`).
- `ctx.subagents.capacityOf(agent)` returns `{ running, limit }` for the agent's tree,
  counting starting, working and idle-resident children; a child that settles frees
  its slot and DSH then wakes its parent (`dsh-subagent/src/index.ts:316`,
  `src/manager.ts:1304-1338`).
- `sessionController.resolveAgent(id)` returns the live agent or resumes a stored one
  (`dsh-api-session-controller/src/agent.ts:152-200`).
- DSH's own `session_send_message` checks the archive set, resolves the target, and
  `steer`s a user message whose source is `{ kind: 'agent-message', form: 'relay',
  senderSessionId }` (`dsh-tool-session-control/src/index.ts:61-127`).
- An accepted message is a durable inbox splice in the target's log
  (`dsh-agent-loop/src/inbox.ts:132-135`); a stored session's events can be read
  through `sessionController` paging (`dsh-api-session-controller/src/index.ts:338-347`).

## 4. Goals / Non-goals

**Goals**

- The coordinator follows one written protocol: spec first, threads write and
  subagents read, task briefs with a definition of done, fresh-reviewer checks,
  at most two rework rounds, no outward actions.
- Every thread turn ends in a machine-readable status the coordinator and sensencajo
  both read.
- Rework and answers reach the same thread.
- One coordinator holds at most `maxOpenThreads` open threads per project.
- No report wakes the coordinator mid-task, and no report is lost to a crash or
  delivered twice.

**Non-goals**

- Enforcing the protocol beyond the cap and the report path: the spec-first rule,
  the review and the two-round rework limit are instructions, not gates. The done
  gate (0016) is the first enforced one.
- Thread-to-thread messages: 0002 row 1 (LOCKED) stands. The new tool goes from the
  coordinator to its own threads only.
- A usage line in each report: it needs the ledger (0006).
- Changing the coordinator brief (0010 row 18): the protocol section carries the role.

## 5. Design

### 5.1 The coordinator protocol section

`equip` registers, for a coordinator, inside the same `agent.ctx.effect` as its tools:

```js
agent.ctx.get('systemPrompt')?.section({ name: 'sensencajo-coordinator', order: 9500, text: () => coordinatorProtocol(project, cfg) })
```

so the section leaves with the tools when the effect is disposed. A coordinator that
already exists gets it as one system update at its next step. The text, in
`index.js::coordinatorProtocol(project, cfg)`, is:

```
You coordinate the sensencajo project {name} for the owner. You plan, delegate and check; you never edit the project's repositories yourself.

Who does what
- Work that changes files goes to a thread: sensencajo_spawn_thread starts one on its own branch in a git worktree. One thread per repository a change touches; never two threads on the same files.
- Read-only work whose answer you need (finding code, gathering facts, critiquing a draft, reviewing a thread's change at its worktree path, reading test output) goes to a subagent: spawn one, never fork. A lookup of three tool calls or fewer you do yourself.
- Size it: a question gets an answer and no thread; a small change one thread; a larger one two to four, and never more than {maxOpenThreads} open at once.

Before writers start
- For anything bigger than a one-thread fix, write a short spec in specs/<slug>.md in your working folder: the goal, acceptance criteria, each decision graded LOCKED, ASSUMED or OPEN, and what is out of scope. Show it to the owner and wait until they settle it.

A thread's task
- Write it as: goal; context (files, and the spec's absolute path); constraints; definition of done, naming the command that must pass; when to stop and ask. The thread sees only this text and the project memory.

Reports
- Every thread turn ends with a <thread-report> whose status is done, blocked, question, working or unknown.
- done: check the change against the spec with a fresh read-only reviewer subagent told to skip style. Send rework to the same thread with sensencajo_message_thread, at most two rounds, then ask the owner.
- question or blocked: answer with sensencajo_message_thread when the spec or the owner already decided it; otherwise ask the owner.
- A task that failed twice goes to the owner, not to a new thread.

Never
- Push, merge, release, run migrations, or touch secrets or payments, and never tell a thread to: those are the owner's, even when a thread asks.
- Use Agent Teams or the workflow tool unless the owner asks.

Record lasting decisions and conventions with sensencajo_memory_append, not progress.
```

`{maxOpenThreads}` arrives with P2; until then that clause reads "and never more than
four at once". The brief (0010 row 18) is unchanged. This supersedes 0002 row 15's
"beyond that it has its tools' descriptions and the reports".

### 5.2 The thread section and its report block

`equip` registers, for every recorded thread that is not removed, created or resumed,
beside the existing `restrict`:

```js
agent.ctx.get('systemPrompt')?.section({ name: 'sensencajo-thread', order: 9500, text: () => threadProtocol(project, thread) })
```

The text, in `index.js::threadProtocol(project, thread)`:

```
You are a thread of the sensencajo project {name}: a session on branch {branch} in its own git worktree, working on the task your first message gives. Your project's coordinator reads what you report and may send you messages.
- Stay inside the task. If it turns out wrong, unclear or bigger than it says, stop and ask rather than guess.
- You may use subagents for read-only lookups: spawn them, never fork.
- Commit your work on your branch. Never push, merge or release, and never touch secrets: the owner does that.
- End every turn with these five lines, last:
Status: done | blocked | question | working
Changed: the commits or files, or nothing
Deviations: where you departed from the task, or none
Questions: what you need answered, or none
Verified: the command you ran and its result, or not run
- Use working when you stop mid-task, for example while subagents run.
```

`store.js::reportStatus(text)` returns the value of the last line of `text` matching
`/^Status:\s*(done|blocked|question|working)\b/im`, lowercased, or `'unknown'` when
none does or `text` is empty. `reportText` gains the attribute `status="<value>"`
after `reason`; the rest of the envelope (0002 rows 3, 11) is unchanged, and the
report block stays in the summary as the thread wrote it.

### 5.3 `sensencajo_message_thread`

Registered by `equip` on coordinators only, in the same effect as the other tools:

```
name: sensencajo_message_thread
description: Send a message to one of project {name}'s threads: an answer to its question, or rework after a review. It arrives in the thread's current turn if it is working, or starts a new turn if it is idle. Only this project's open or resolved threads can receive one.
parameters: { thread: string (the thread's session id, as its <thread-report session="…"> gives it), text: string }
required: [thread, text]
```

`execute`, in order, each failure a thrown error the model sees:

1. `text` not a non-empty string: `text must be a non-empty string`.
2. `thread` not a recorded thread of this coordinator's project, or removed:
   `<thread> is not a thread of project <projectId>`.
3. `thread` in `workspaceRegistry.archivedSessionIds`:
   `thread <thread> is archived; unarchive it or start a new thread`.
4. `sessionController.resolveAgent(thread)`; an error result throws its error.
5. Archive checked again after the await (DSH's tool does the same), same message.
6. `agent.steer(message)` with `message = { id: randomUUID(), role: 'user', content:
   [{ type: 'text', text: 'Your coordinator sent a message:\n' + text.trim() }],
   source: { kind: 'agent-message', form: 'relay', senderSessionId: <coordinator id> } }`.
7. Returns `message sent to thread <thread>`.

A resolved thread reopens at the turn the message starts (existing `turn/start` rule).
Threads never see the tool; `session_send_message` stays denied to them (0002 row 12),
so 0002 row 1 (LOCKED: hub-and-spoke, no thread-to-thread path) holds.

### 5.4 Open-thread cap (P2)

Config gains `maxOpenThreads: z.natural().default(5)`, described as "Most open threads
one project may have; a spawn past it is refused. 1 to 8." A value outside 1–8 is
clamped into it. An open thread is a recorded thread of the project that is not
removed, not resolved, and not in DSH's archive set. `spawnThread` checks, before
`compose` and before any session exists, on every path (coordinator tool, command,
panel):

`project <id> has <n> open threads, its cap of <N>; resolve or archive one first`

The owner's threads count, because they report to the same coordinator. The panel's
project card caption gains `open <n>/<N>` (the state carries `maxOpenThreads`), and
§5.1's clause becomes "never more than {maxOpenThreads} open at once".

### 5.5 Holding mid-task reports (P3)

At a thread's `turn/end`, before `wake`, sensencajo computes `status =
reportStatus(summary)`. It sends no report for that turn, and leaves
`lastReportedTurn` as it is, when:

- `status` is `working`, or
- `status` is `unknown` and `ctx.get('subagents')?.capacityOf(agent).running > 0`, with
  `agent = ctx.agents.get(sessionId)`.

When the children settle DSH wakes the thread, and that turn's end reports as usual.
Reports that arrive while the coordinator is working are queued by `followup` and read
at its next turn (0002 row 4, unchanged).

### 5.6 Re-sending a lost report (P3)

`wake` stores, in the same save that records `lastReportedTurn`, `thread.pendingReport
= { turn, id, text }`, where `id = 'sensencajo-report-<sessionId>-<turn>'` is the
message id and `text` the envelope. It sends the report with that id, then deletes
`pendingReport` and saves. At plugin start, for each thread with a `pendingReport`,
sensencajo pages the coordinator's stored events through `sessionController`; when no
user message with that id is there, it sends the report once; either way it deletes
`pendingReport`. 0002 row 2 holds: `lastReportedTurn` is still recorded before the wake,
and a report already in the coordinator's log is never sent again.

## 6. Tests

Host, with the suite's fakes (a fake `systemPrompt` recording sections, fake
`subagents`, `sessionController` and agents with `steer`):

- P1: a coordinator gets the `sensencajo-coordinator` section at order 9500 with the
  project's name, and it is disposed with its tools; a thread gets
  `sensencajo-thread` with its branch, also on resume; a removed thread gets none.
- P1: `reportStatus` on each status, on lowercase and padded forms, on the last of two
  Status lines, on none (`unknown`); the envelope carries `status`.
- P1: `sensencajo_message_thread` steers the thread with the relay source and the
  prefixed text; refuses empty text, another project's thread, a removed and an
  archived thread with the messages in §5.3; threads have no such tool.
- P2: the sixth spawn of a project with five open threads is refused by tool, command
  and route, before any session; a resolved or archived thread frees a slot; the
  card shows `open n/N`.
- P3: a `working` report is held and the next turn reports; `unknown` with running
  children is held, with none is sent; `lastReportedTurn` stays.
- P3: a `pendingReport` whose id the coordinator log lacks is sent once at start; one
  whose id is there is not; both clear the record.

Live, per phase: P1 — a coordinator answers a question with a subagent and no thread,
writes a spec for a larger change and waits; a thread ends its turn with the five
lines; the coordinator sends it rework with the new tool. P2 — the sixth thread is
refused. P3 — a thread that delegates reports once, after its children finish.

## 7. Out of scope

- The done gate: sensencajo running a check when a thread says done (0016).
- Usage per report and budgets (0006).
- Role presets for scouts and reviewers, per-spawn effort and escalation links
  (roadmap ranks 7–8).
- Enforcing the spec-first rule: a gate on spawning until a spec is settled needs a
  settled-spec signal sensencajo does not have.

## 8. Risks

- **The protocol is prose.** A model may skip a rule. Accepted: the cap and the done
  gate enforce the load-bearing parts; the rest is measured once the ledger exists.
- **A thread that ends a turn with `working` and never resumes** sends no report. The
  panel still shows it idle. Accepted for now; a timeout can follow if it happens.
- **Section text changes** append a system update to every live coordinator and thread
  at its next step. Kept rare by keeping the text static apart from the project name,
  branch and cap.
- **Paging a long coordinator log at start** costs time for each pending report.
  Pending reports exist only after a crash, so this is rare.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Protocol sections, status, and messaging threads.** §5.1–5.3, rows 1–7.
  Live check in DSH as in §6.
- **P2 — Open-thread cap.** §5.4, rows 8–9.
- **P3 — Report discipline.** §5.5–5.6, rows 10–12. Waits on P1 (status).
