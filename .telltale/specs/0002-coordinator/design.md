# Spec 0002 — Coordinator (hub-and-spoke)

- **Status:** 🚧 In progress — phase 1 (M4a–M4c) built 2026-12-16: per-project coordinator command, one bounded report per thread turn, coordinator-only spawn tool, threads denied session_send_message, coordinator row in the panel; live DSH verification (§7) pending.
- **Scope:** One long-lived coordinator session per project. On a thread's `turn/end`,
  deliver one structured wake envelope to the coordinator at most once per turn; the
  coordinator integrates and may spawn follow-up threads across the project's `dirs[]`.
  Hub-and-spoke only — no thread↔thread messaging. Touches `index.js`, `store.js`, the
  panel. Not in scope: peer-to-peer thread messaging, CI/PR polling.
- **Related:** DSH `agents` (`get`/`create`/`followup`), `agent.inject`, `turn/end` event,
  `sessionProjections`; 0001 §5 (agent create) and §6 (store.json).

---

## 1. Summary

The coordinator is the hub; threads are spokes. Each thread reports its turn result to the
coordinator; the coordinator integrates and re-dispatches. For a multi-repo product the
coordinator picks which `dirs[]` a follow-up touches and spawns one thread per dir (each in
that repo's worktree).

## 2. Motivation

0001 M0–M3 leaves threads fire-and-forget: nothing wakes when a thread finishes, so a
multi-step or multi-repo task cannot hand work between threads. The coordinator adds the
"one session manages the product" layer without peer-to-peer complexity.

## 3. Current state

- 0001 gives `spawnThread` (one thread = one worktree in one `dir`), project registry,
  memory injection, and the panel.
- No coordinator session, no `turn/end` listener, no cross-thread hand-off.

## 4. Constraints (extract each as a graded decision row)

The decision rows are in [decisions.yaml](decisions.yaml).

1. **Hub-and-spoke only.** Threads report to the coordinator; no thread↔thread messages.
2. **At most one wake per thread turn.** Dedup by the thread's last reported turn seq.
3. **Wake envelope is structured** (`sessionId`, `projectId`, `turn`, a bounded result
   summary) — never raw message bodies.
4. **Coordinator wake uses `agent.followup()`**; `agent.inject()` queues without waking.
5. **Coordinator model/preset are per-project** (`coordinatorDefaults`), independent of
   `threadDefaults`.
6. **No coordinator configured → no wake, no envelope, no model call**; record at most one
   `wake/skipped` per project per window.

## 5. API contract

- `turn/end` event data: `{ turn: number, reason: 'completed'|'aborted'|'blocked'|'error'|'max-tokens'|'interrupted'|'forked' }`.
- `agent.followup(message)` wakes the agent; `agent.inject(message)` does not.
- `ctx.agents.get(id)`, `ctx.agents.create(options)` (see 0001 §5).
- store.json: add `coordinatorSessionId` to a project; add `lastReportedTurn` to a thread.

## 6. Milestones + acceptance

- **M4a — coordinator session.** Create/persist/read one coordinator session per project.
  Accept: `project … coordinator` command or auto-create; id stored; panel shows it.
- **M4b — wake.** `turn/end` listener → build envelope → `followup` to the coordinator,
  at most once per turn. Accept: a finished thread wakes the coordinator exactly once per
  turn; no coordinator → zero wakes; envelope carries the bounded result summary.
- **M4c — re-dispatch.** The coordinator spawns follow-up threads via `spawnThread`, fanning
  out across `dirs[]`. Accept: a follow-up thread starts in a different `dir` of the project.

## 7. Verification

Same §8 protocol as 0001: install → `list_plugins` active → `cordis_inspect` → host logs →
side-effects (a new thread + its worktree after a coordinator re-dispatch); visual in the panel.
