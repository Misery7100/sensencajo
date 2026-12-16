# Spec 0009 — Worker routing: per-spawn preset and model

- **Status:** ✅ Implemented — phases 1–2 built 2026-12-16: the coordinator's spawn tool and the slash thread command route one thread to its own preset and provider/model, checked like the project values, with the preset roster in the tool description; checked live by the owner with a coordinator.
- **Scope:** The coordinator's `sensencajo_spawn_thread` tool gains optional `preset`,
  `provider` and `model` arguments, so one spawn can route a task to a different preset
  and model than the project's `threadDefaults` and `preset`. Unset arguments fall back
  to the project values. Touches `index.js` (`spawnTool`, `spawnThread`, `compose`),
  `store.js` (argument parsing for the slash `thread` command), the tests. No store
  format change; no new host services.
- **Related:** 0001 §5 (`agents.create`, `agentPresets.resolve/mount`, `modelController.catalog`),
  0002 (`spawnTool`, the coordinator), 0003 (`editProject` model validation, the
  `catalogRejects` helper), the mode presets `research`, `plan`, `implement`,
  `review-loop` (bundle `@local/dsh-mode-presets`).

---

## 1. Summary

Today every thread the coordinator spawns runs on the project's one preset and one model.
This spec lets a spawn choose: the tool takes an optional `preset` and an optional
`provider`/`model` pair, validates them the way `project edit` already does, and mounts
them on the new session. The coordinator decides per task — review on `review-loop` and a
strong model, a fix on `implement` and a cheap one — without touching the project.

## 2. Motivation

- 0002 made the coordinator the hub that spawns threads, but `spawnTool` accepts only
  `dir` and `task`; `spawnThread` reads `project.preset` and `project.threadDefaults`
  unconditionally. A dotdash review and a dotdash fix therefore run on the same preset
  and model, or the owner edits the project between spawns.
- The four mode presets exist and differ in tools and persona; the model split
  (strong for planning and review, cheap for implementation) is the owner's stated
  policy. The coordinator cannot express either today.

## 3. Current state

- `index.js` `spawnTool(project)`: `parameters.properties = { dir, task }`,
  `required = ['dir', 'task']`, `additionalProperties: false`; `execute` calls
  `spawnThread(caller, { projectId, dir, task })`.
- `index.js` `spawnThread`: `compose(project, project.threadDefaults, project.preset)`
  — the project's defaults and preset, always.
- `index.js` `compose(project, wanted, presetId)`: resolves the model through
  `modelOptions` (inherit when `wanted.model === ''`, else `catalogRejects` against
  `modelController.catalog()`) and the preset through `agentPresets.resolve`, then mounts
  it in `setup`.
- `index.js` `editProject` (0003): the same validation for a project's standing values.
- `store.js` `parseCommand`: `thread <projectId> [--dir <path>] <task>`.

## 4. Goals / Non-goals

**Goals**

- Optional `preset`, `provider`, `model` on the spawn tool and the slash `thread` command.
- Fallback to the project's `preset` and `threadDefaults` when an argument is unset.
- One validation path: reuse `compose`'s model check and `agentPresets.resolve`; no second
  validator.

**Non-goals**

- No roster of named experts or personas (the mode presets are the routing axis).
- No per-spawn `effort`; the model's own effort default applies. Add it when a task needs it.
- No change to the coordinator's own preset or model (0002's `coordinatorDefaults`).
- No automatic classification: the coordinator is the classifier; it reads the task and
  picks the arguments.

## 5. Design

### 5.1 Tool arguments

`spawnTool(project).parameters.properties` gains:

```ts
preset?:   string   // enum: the ids the preset registry lists, e.g. research | plan | implement | review-loop
provider?: string   // a provider id from the live catalog
model?:    string   // a model id under that provider
```

`required` stays `['dir', 'task']`. `provider` and `model` must be given together; one
without the other is a usage error naming the missing half.

### 5.2 Resolution

`spawnThread(caller, { projectId, dir, task, preset, provider, model })`:

1. `wanted = (provider !== undefined) ? { provider, model, reasoningEffort: '' } : project.threadDefaults`
2. `presetId = preset ?? project.preset`
3. `compose(project, wanted, presetId)` — unchanged; it validates and mounts.

A spawn that names no arguments behaves exactly as before.

### 5.3 Preset list for the enum

The tool's `preset` enum is built when the tool is registered, from the preset registry:
`ctx.agentPresets.list()` → ids. When the registry is unavailable the property is omitted
and the argument is refused with a clear error, as a project preset is today.

### 5.4 Slash command

`store.js` `parseCommand` accepts `thread <projectId> [--dir <path>] [--preset <id>]
[--provider <id>] [--model <id>] <task>` and passes the values through.

### 5.5 Tool description

`spawnTool.description` ends with one sentence per preset, from the registry's
descriptions, so the coordinator routes without guessing: for example
`review-loop — reviews code and PRs read-only; re-reviews after a fix`.

### 5.6 Failure semantics

- Unknown preset id → the error `agentPresets.resolve` already raises, prefixed with the
  tool name.
- Unknown provider or model → the `catalogRejects` reason, prefixed with the tool name.
- `provider` without `model` or the reverse → a usage error before any session is created.
- No session or thread record is left behind on any of these; the reservation 0002 made
  before `agents.create` is released in the existing `catch`.

## 6. Tests

- A spawn with `preset: 'review-loop'` mounts that preset; the project's preset is untouched.
- A spawn with `provider`/`model` creates the session on that model and leaves
  `threadDefaults` as it was; an unknown model is refused with the catalog's reason.
- A spawn with no routing arguments produces the same session as before the change.
- `provider` without `model` is refused before `agents.create` is called.
- `parseCommand` reads the three new options and rejects a lone `--provider`.

## 7. Out of scope

- A per-spawn effort argument; the coordinator's own routing; a roster of experts; a
  pipeline object. Each waits for a week of use on dotdash to show it is needed.

## 8. Risks

- The preset list may change between the tool's registration and the spawn; the registry
  resolves the id at spawn time, so a removed preset fails cleanly rather than silently.
- A coordinator may over-route (strong model for everything). The panel shows each
  thread's model (0001 M3), so the cost is visible; 0006 would add the totals.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — tool arguments and resolution.** The three arguments, the fallback, the shared
  validation, the tests. Nothing else changes.
- **P2 — slash command and descriptions.** The `thread` options and the per-preset
  sentences in the tool description.
