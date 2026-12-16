# Spec 0001 — DSH project commander (sensencajo)

- **Status:** 🚧 In progress — phase 1 (M0–M3) built 2026-12-16: bundle skeleton, project registry and memory injection, worktree threads, read-only panel; M4 (coordinator) built under spec 0002; live DSH verification (§8) pending.
- **Scope:** A DSH host+client plugin (the repo itself is the bundle) that gives each
  product a project registry, per-project memory injection, isolated worktree threads,
  and one lean panel. Touches this repo only. Not in scope: the coordinator (a later
  phase), PR polling, routines, reminders, budget, library/artifacts, trash, auto-retry,
  reimplementing git/sessions/subagent, and porting `dsh-expert-orchestrator` or any
  expert roster.
- **Related:** DSH core services `agents`, `worktrees`, `workspaceRegistry`,
  `agentDefaultModel`, `tokenMeter`, `sessionProjections`, `systemPrompt`, `webServer`;
  dsh-doc `references/practices.md`, `references/ui-plugin.md`, `references/compositions.md`.

---

## 1. Summary

sensencajo is a thin DSH plugin that composes DSH core services — it does not reimplement
git worktrees, sessions, or subagent spawn. One project = one registry entry (dirs, repos,
memory, model default, preset). A thread is a new session in a git worktree on a chosen
preset and model. Memory is injected by cwd match. One lean panel lists projects → threads
→ state / model / token rate.

## 2. Motivation

Replace Claude Code with a self-owned DSH workflow: one project view, economical memory,
per-project worker pipelines, and token/model transparency — without carrying the ~40k
lines of `dsh-projects` (5–10% used) or the ~9.6k lines of `dsh-expert-orchestrator`
(~500 used).

## 3. Current state — what DSH core already provides

- `worktrees` — create/enter/exit/cleanup a git worktree at a pinned revision.
- `agents` — create/resume a session (with `agentPreset` and `agentOptions.model`).
- `workspaceRegistry` — workspace/session grouping.
- `agentDefaultModel` — the inherited default model.
- `tokenMeter` — per-session token pressure / measurements.
- `sessionProjections` — derived per-session state (pure fold, no rescan).
- `systemPrompt.section()` / `agent.inject()` — prompt and per-agent context injection.
- Core `subagent` / `subagent_fork` / `workflow` — fan-out (used later, not reimplemented).

## 4. Constraints (extract each as a graded decision row via `telltale row add`)

The decision rows are in [decisions.yaml](decisions.yaml).

1. **Session log is the only source of truth.** Derive per-session state through
   `ctx.sessionProjections` (pure `apply(state, event)`), never by rescanning
   `session.events` on `session/event`.
2. **No new session event types.** Unknown non-ignorable types are rejected on reopen;
   derive from existing events or keep data in a storage service.
3. **Registrations are effects owned by a context.** Per-agent behavior registers on
   `agent.ctx` (from an `agent/created` listener); keep that disposer keyed by agent in
   the plugin's own effect too.
4. **Weakest mechanism.** Prompt text via `ctx.systemPrompt.section()`; per-agent context
   via `agent.inject()` (logged as `agent/inbox/spliced`, does NOT wake — use
   `agent.followup()` to wake).
5. **Client module is a single lazy factory.** React and `ctx` come from the slot
   injection. No `import React`, no JSX build, no Vite/bundler, no
   `@deepseek-ai/dsh-client-ui-primitives` or any Harness Client package.
6. **Theme tokens only** — `--dsw-alias-*`; literal colors only for artwork.
7. **No hardcoded model/provider strings.** Empty `threadDefaults.model` inherits
   `agentDefaultModel.currentSelection()`; an override is validated against the live model
   catalog at spawn and rejects unknown ids with a clear error.
8. **Tunable values live in the plugin `Config`** (survives upgrades).
9. **Scope boundary.** Coordinator, PR polling, routines, reminders, budget, library, and
   native-list shadowing are out of this spec; fan-out uses core `subagent`/`workflow`.

## 5. DSH API contract (authoritative — copy these exact shapes)

Create a thread session — `ctx.agents.create(options)`:

```ts
interface CreateAgentOptions {
  readonly sessionId: SessionId;
  readonly meta?: {
    readonly cwd?: string;
    readonly parentSession?: SessionId;
    readonly isSeeded?: boolean;
    readonly origin?: SessionOrigin;         // 'subagent' | 'side' | 'rewind'
    readonly delegationDepth?: number;
    readonly agentPreset?: string;
  };
  readonly agentOptions?: AgentOptions;      // ← model goes here
  readonly seed?: readonly SessionEvent[];
  readonly setup?: AgentSetup;
}
interface AgentOptions {
  provider?: string;
  model?: string;
  reasoningEffort?: ReasoningEffortId | undefined;
  maxTokens?: number;
}
interface AgentHandle { agent: Agent; dispose(): Promise<void>; }
// Agent = { readonly id: SessionId }
```

Isolate into a git worktree — `ctx.worktrees.create(agent, request, signal?, onPhase?)`:

```ts
interface CreateWorktreeRequest { name?: string; from?: string; fetch?: boolean; }
interface CreatedWorktree { path: string; branch: string; baseCommit: string; repositoryRoot: string; }
// also: enter(agent, { name }), exit(agent), cleanupOf(sessionId, revision)
```

Workspace — `ctx.workspaceRegistry`: `list(): Workspace[]`, `create(path, title?)`,
`resolveByPath(path)`.

Default model — `ctx.agentDefaultModel.currentSelection(): ModelSelection`,
`saveSelection(next)`. `ModelSelection ≈ { provider, model, reasoningEffort? }`.

Tokens — `ctx.tokenMeter`: `contextPressure(session)`, `measure(session, requestHeader?)`,
`estimateMessage(message)`.

Client slots (register a lazy factory via `ctx.slots.inject` + `ctx.slots.register`):
`sidebar.panellist` (panel entry), `sidebar.panel.icon` / `sidebar.panel.trailing`,
`main` (keyed central panel, key e.g. `sensencajo`), `sidebar.right.pane.tab` (GitHub later).

Events (for the later coordinator): `turn/end`, `agent/created`, `agent/disposed`,
`agent/assistant-stream`, `tool/result`.

## 6. Data model

`~/.dsh/sensencajo/store.json` (atomic writes, 250 ms coalescing):

```json
{
  "format": 1,
  "projects": {
    "<projectId>": {
      "id": "<projectId>", "name": "dotdash", "dirs": ["/abs/path/to/repo"],
      "repos": ["owner/repo"], "memory": "memory/MEMORY.md",
      "threadDefaults": { "provider": "", "model": "", "reasoningEffort": "" },
      "preset": "implement", "createdAt": 0, "updatedAt": 0
    }
  },
  "threads": {
    "<sessionId>": {
      "projectId": "<projectId>", "state": "working|idle|resolved",
      "dir": "/abs/path/to/repo", "branch": "sensencajo/<projectId>-<n>",
      "worktree": "/abs/path/.dsh-worktrees/<repo>/<projectId>-<n>",
      "baseCommit": "<sha>", "task": "…", "createdAt": 0, "lastActivityAt": 0
    }
  }
}
```

Memory is plain markdown per project, injected when the session cwd is inside a project
`dir` (project root = nearest `.git` ancestor). Keep it small — it is injected every turn.

## 7. Milestones + acceptance criteria

- **M0 — skeleton.** `package.json` (`dsh.bundle.patch` + `dsh.client`), `cordis.patch.yml`,
  `index.js` (`apply(ctx)`), `client.js` (lazy factory rendering a fixed string).
  Accept: `install_bundle` → `list_plugins` shows `fiberPhase: active`, no diagnostic;
  client slot renders.
- **M1 — registry + memory injection.** Create/list/delete projects; cwd match →
  `agent.inject()` the memory. Accept: a session whose cwd is inside the project dir
  receives the memory text (visible as `agent/inbox/spliced`).
- **M2 — thread spawn.** `agents.create({ meta: { cwd, agentPreset, parentSession },
  agentOptions })` + `worktrees.create(agent, { name })`; record the thread. Accept: a new
  session on the chosen preset/model inside `<repoParent>/.dsh-worktrees/<repo>/<id>-<n>`;
  branch at the pinned base commit; source-checkout uncommitted files untouched.
- **M3 — lean panel.** `sidebar.panellist` entry → `main` page keyed `sensencajo`.
  Accept: projects → threads → state/model/tokens, read-only, host-themed, light+dark.
- **M4 — coordinator (last).** One long-lived session per project; on `turn/end`, deliver
  one structured wake envelope at most once per turn; wake via `agent.followup()`.

## 8. Verification protocol

- **DSH session (functional):** `install_bundle` from this repo → `list_plugins`
  (`fiberPhase: active`) → `cordis_inspect` Service/Tool/Slots/Config → host logs →
  side-effects (worktree dir, `store.json`).
- **User (visual):** panel, theme, flows, in the web GUI.
- **Reload:** host change → re-install; client change → client rebuild + page refresh.

## 9. Non-goals (repeated so they are not accidentally built)

No reimplementation of git worktrees, sessions, or subagent spawn. No expert roster.
No PR/routines/reminders/budget/library. No native-list shadowing. No hardcoded models.
