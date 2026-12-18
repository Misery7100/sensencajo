# Spec 0003 — Project edit and memory write-back

- **Status:** ✅ Implemented — phase 1 (M5a–M5b) built 2026-12-16 and used live by the owner since: project edit with key=value options and catalog-checked model fields, memory set/append for users, sensencajo_memory_append for coordinators.
- **Scope:** Two small registry/memory commands: `project edit` (change name/model/preset/memory
  of an existing project) and `memory set`/`memory append` (the agent writes the project's
  `MEMORY.md`). Touches `index.js`, `store.js`, `parseCommand`.
- **Related:** 0001 §4 (constraints) and §5 (model validation via `modelController.catalog()`).

---

## 1. Summary

`project edit` fills the gap left by `project add`: model/preset/memory cannot be changed
after creation without hand-editing `store.json`. `memory set` lets a thread persist its
outcome into project memory so the next thread inherits it — the write half of the memory
loop that 0001 only reads.

## 2. Current state

- `project add` accepts `--model/--provider/--preset/--memory`; there is no edit path.
- Memory is injected on `agent/created` (0001 M1) but never written back.

## 3. Constraints

The decision rows are in [decisions.yaml](decisions.yaml).

1. `project edit` reuses the 0001 model validation (`catalogRejects(await modelController.catalog(), selection)`);
   unknown model ids are rejected with a clear error.
2. `project edit` writes `store.json` atomically and preserves unmentioned fields.
3. `memory set` truncates at `memoryMaxChars` with the same `[memory cut at …]` marker as
   injection; `memory append` appends a dated line instead of replacing.

## 4. Milestones + acceptance

- **M5a — `project edit <id> [--name --model --provider --preset --memory]`.** Accept:
  `project edit dotdash --model deepseek-flash --provider deepseek-account` → new threads
  spawn on flash; invalid model id is refused.
- **M5b — `memory set <projectId> <text>` and `memory append <projectId> <text>`.** Accept:
  `memory set` writes `MEMORY.md`; the next thread's injected memory contains the new text.

## 5. Verification

Same as 0001; smoke: `project edit` then `thread` (check the panel model), then `memory set`
and a fresh thread (check the injected memory in the session log).
