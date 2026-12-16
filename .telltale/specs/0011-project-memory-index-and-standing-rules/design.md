# Spec 0011 — Project memory index and standing rules

- **Status:** 📝 Draft — not started. Depends on 0001, 0003.
- **Scope:** Project memory stops losing its newest lines once it grows past
  `memoryMaxChars`, every project session can read memory on demand, memory can be split
  into an index and topic files, and a project can carry standing rules the owner writes
  and no agent can change. Touches `index.js` (`memoryText`, the memory tools, injection),
  `store.js` (cutting, the command grammar), `client.js` (a rules field in the Settings
  modal), the tests. New files under a project's memory folder; no store.json change.
- **Related:** 0001 (memory injection on `startup`, `clear`, `compact`), 0003 rows 3–5
  and 7 (memory set and append, append-only agent writes, the over-length reply);
  `dsh-agent-instructions` (DSH loads `AGENTS.md`/`CLAUDE.md` per repository); prior art:
  Claude Code's auto-memory (an index of one-line pointers plus topic files) and
  `@kangyishuai/dsh-projects` (`instructions.md` plus a `MEMORY.md` index and
  `memory/fragments/<slug>.md`).

---

## 1. Summary

The memory block a session receives keeps the newest lines when the file is too long,
and says how many older lines it left out. Every project session gets a
`sensencajo_memory_read` tool to read the whole file or a topic. The coordinator can file
a fact under a topic, which lives in its own file and is named once in `MEMORY.md`. A
project can have a `rules.md` the owner writes in the Settings modal or with a command,
injected before memory, which no agent tool writes.

## 2. Motivation

- Memory is one file, `MEMORY.md`, appended to by the coordinator and the owner
  (0003 rows 4–5). Only its first `memoryMaxChars` (8,000) characters are injected:
  `cutMemory` keeps the start (store.js:217). Past that, every new fact is written but
  never reaches a session; the append reply warns, but only the coordinator reads it.
- An agent cannot look at memory past the cut: there is no read tool.
- The owner has nowhere to put project-wide standing rules ("never push to main", "run
  the e2e suite before a PR") apart from memory, where an agent's appended line can
  contradict them, or a repository's `AGENTS.md`, which cannot hold rules for a project
  that spans several repositories.

## 3. Current state

- `memoryText` (index.js:53) reads `memoryPath(cfg.root, project)` (store.js:104: an
  absolute `project.memory`, or `<root>/projects/<id>/<project.memory>`, default
  `memory/MEMORY.md`), trims it, cuts it with `cutMemory`, and wraps it in
  `<project-memory project="<name>">`.
- It is injected once per fresh context: on `agent/created` with source `startup`,
  `clear` or `compact` (index.js:33, index.js:67-77), into every session whose folder
  belongs to a project (`projectForCwd`).
- `sensencajo_memory_append` (index.js:474) is registered on coordinators only and
  appends `- YYYY-MM-DD: <text>` (`datedLine`, store.js:222). `/sensencajo memory set`
  replaces the file, cut at `memoryMaxChars`; `memory append` appends (0003 rows 3–4).
- `dsh-agent-instructions` injects each repository's `AGENTS.md`/`CLAUDE.md` chain, so a
  thread already receives the rules of the repository it works in.

## 4. Goals / Non-goals

**Goals**

- No fact written to memory silently stops reaching sessions.
- Any project session can read the full memory, or one topic, when it needs it.
- Standing rules the owner writes, injected into every project session, that agents
  cannot edit.

**Non-goals**

- Search over memory (embeddings, a vector store): more machinery than one project's
  notes need.
- Automatic condensing of memory by a model: the owner condenses with `memory set`.
- A memory browser in the panel: waits until the files exist and their use is seen.
- Replacing repository `AGENTS.md`: rules here are the project's, across repositories.

## 5. Design

### 5.1 Injection keeps the newest lines

When `MEMORY.md` is longer than `memoryMaxChars`, whole lines are dropped from the
start until the rest fits, and the block begins with
`[<n> older lines omitted; read them with sensencajo_memory_read]`. A single line longer
than the budget is cut at its end with `[memory cut at <max> characters]`. This replaces
the head cut for injection only; `memory set` keeps its own cut (0003 row 3). The
append reply of 0003 row 7 changes to name the omitted older lines instead of the
newest ones.

### 5.2 Reading memory

`sensencajo_memory_read` is registered on every session that belongs to a project
(coordinator and threads). With no argument it returns the whole `MEMORY.md`; with
`topic` it returns `memory/<topic>.md`, the folder of `MEMORY.md`. A topic is
`[a-z0-9-]{1,40}`; anything else is refused before any file is read. A missing topic
reads `no memory topic <topic>; topics: <list>`. Reading is uncapped by
`memoryMaxChars`, since the agent asked for it.

### 5.3 Topics

Row 1 decides whether topics exist. If they do: `sensencajo_memory_append` gains an
optional `topic`. With it, the dated line goes to `<topic>.md` next to `MEMORY.md`, and
the first line filed under a new topic also appends `- YYYY-MM-DD: topic <topic>: <text>`
to `MEMORY.md`, so the index names every topic and is still what gets injected.
`/sensencajo memory append <projectId> [topic=<topic>] <text>` does the same. Existing
`MEMORY.md` files are the index as they stand; nothing is moved.

### 5.4 Standing rules

Row 5 decides whether rules exist and where. If `rules.md`: the file is
`<root>/projects/<id>/rules.md`. It is injected at the same moments as memory, before
it, as `<project-rules project="<name>">…</project-rules>`, cut at `rulesMaxChars`
(config, default 8000) with `[rules cut at <max> characters]`. The owner writes it in
the project Settings modal (a multi-line field `Standing rules`) or with
`/sensencajo rules set <projectId> <text>`; an empty text deletes the file. No agent
tool writes it, and the memory tools refuse a topic named `rules`.

## 6. Tests

- `cutMemory` for injection: a file over the budget keeps its newest whole lines and
  the omitted count; one over-long line is cut at its end.
- `sensencajo_memory_read`: whole file, a topic, a missing topic with the list, a bad
  name refused, registered on a thread as well as a coordinator.
- Topics (if row 1 keeps them): the first append to a topic adds one index line; the
  second does not.
- Rules (if row 5 keeps them): injected before memory; `rules set` with empty text
  deletes the file; no agent tool reaches it.

## 7. Out of scope

- Memory per repository or per thread: memory stays per project.
- Sharing memory between projects.

## 8. Risks

- A coordinator may file everything under topics and leave the index too thin to help.
  The tool description asks for one index line per durable fact and topics for detail;
  the owner sees the files.
- Rules and memory together cost up to `rulesMaxChars + memoryMaxChars` characters in
  every fresh context. Both caps are config.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — keep the newest, read on demand.** §5.1–5.2. Rows 2–4. Fixes the silent loss
  on its own.
- **P2 — topics.** §5.3, if row 1 settles on topic files. Rows 1, 6.
- **P3 — standing rules.** §5.4, if row 5 settles on `rules.md`. Rows 5, 7.
