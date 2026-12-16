# Spec 0004 — Thread lifecycle (resolve + worktree reclaim)

- **Status:** 🚧 Draft — not started. Depends on 0001, 0002.
- **Scope:** Resolve/archive a thread; on archive, reclaim its worktree via
  `worktrees.cleanupOf` when clean and unreferenced, and dispose the agent. Touches
  `index.js`, `store.js`, the panel.
- **Related:** `worktrees.cleanupOf(sessionId, revision) → WorktreeCleanup`; `agents` dispose.

---

## 1. Summary

Threads and their worktrees accumulate. This adds explicit end-of-life: `thread resolve`
marks a thread done; `thread archive` also disposes its agent and reclaims the worktree.

## 2. Current state

- `store.json` keeps every thread forever; worktrees are never reclaimed.
- No `state` transitions beyond what the panel derives live.

## 3. Constraints

1. Archive removes the worktree only when it is clean and unreferenced (reuse
   `worktrees.cleanupOf` semantics); otherwise keep it and report the reason.
2. Thread `state` in `store.json`: `working | idle | resolved | archived`; the panel filters
   by state (resolved/archived are collapsed or hidden).

## 4. Milestones + acceptance

- **M6a — `thread resolve <sessionId>` / `thread archive <sessionId>`.** Accept: state
  transitions and persists.
- **M6b — archive reclaims the worktree and disposes the agent.** Accept: an archived clean
  thread's worktree is removed; a dirty one is kept and reported.

## 5. Verification

Same as 0001; smoke: spawn a thread, resolve it, archive it, confirm the worktree is gone
when clean and kept when dirty.
