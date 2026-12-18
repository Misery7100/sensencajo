# Spec 0007 — UI: project settings and panel polish

- **Status:** ✅ Implemented — phases 1–2 built 2026-12-16 and checked live by the owner in light and dark: per-project Settings modal (models, preset, memory path, dirs) and Global settings defaults through owner-only JSON routes, Sensencajo sidebar label, card thread summary with collapsed and archived lists.
- **Scope:** sensencajo client+host UI polish: a per-project settings modal (gear) that
  edits the coordinator model, thread model, preset, memory path and dirs; a global
  defaults settings; the sidebar label; and a thread summary that collapses resolved or
  archived threads. Touches `client.js`, `index.js`, `store.js`, `locale/en.json`. No
  host-service contract changes.
- **Related:** 0001 §5 (client slots), 0003 (project edit + memory write-back), 0004
  (thread lifecycle — the resolved/archived state this panel hides).

---

## 1. Summary

A gear on each project card opens a settings modal to edit model (coordinator and thread,
with provider/model dropdowns from the live catalog), preset, memory path, and dirs. A
global gear sets defaults for new projects without overwriting per-project values. The
sidebar entry reads "Sensencajo". The panel collapses threads to a summary count and hides
resolved/archived threads.

## 2. Motivation

- Models, preset, memory and dirs are only editable through slash commands (0003) or by
  hand-editing `store.json` — not discoverable from the panel a user is already looking at.
- The sidebar says "Projects" but the product is "Sensencajo".
- The panel renders every thread as a wall; with several threads it becomes noise, and
  once 0004 archives threads the wall holds dead rows. A summary count plus a collapsed
  section is cleaner.

## 3. Current state

- `client.js`: `sidebar.panellist` entry (id `sensencajo`, label `title` = "Projects"),
  a `main` page with `Project`/`Thread` components, `fetch('/sensencajo/state')`.
- `index.js`: `GET /sensencajo/state` returns `{ refreshMs, projects: [{ id, name, dirs,
  preset, model, threads: [{ sessionId, projectId, branch, worktree, task, createdAt,
  state, live, model, tokens }] }] }`.
- `store.js`: project carries `dirs`, `repos`, `memory`, `threadDefaults`, `preset`,
  `coordinatorDefaults`, `coordinatorSessionId`; a thread carries `projectId`, `dir`,
  `branch`, `worktree`, `baseCommit`, `task`, `createdAt`, `lastReportedTurn`.
- The panel shows the model but has no picker; the host exposes the model catalog through
  `modelController.catalog()` (used by 0001/0003 for validation) but not to the client.

## 4. Goals / Non-goals

**Goals**

- Per-project settings modal (gear) editing coordinator model, thread model, preset,
  memory path, dirs.
- Global defaults for new projects.
- Sidebar label "Sensencajo".
- Thread summary count; resolved/archived threads collapsed out of the way.

**Non-goals**

- No budget/cost charts (0006).
- No PR/CI panel (0005).
- No thread lifecycle implementation (0004 owns resolve/archive; this spec only hides
  archived threads once they exist).

## 5. Design

### 5.1 Per-project settings modal

- A gear button on each project card opens a modal.
- Fields: coordinator model (provider + model dropdown), thread model (provider + model),
  preset (dropdown of presets), memory path (text), dirs (list with add/remove).
- The two model dropdowns read the live model catalog; an empty selection means "inherit
  the default model". A new host route `GET /sensencajo/models` returns the catalog
  (`[{ provider, model }]`) so the client does not hardcode providers.
- Save `POST /sensencajo/project` with `{ id, changes }`; the host reuses the 0003
  `editProject` path (same `catalogRejects` validation, same atomic `store.save()`).

### 5.2 Global defaults

- A global gear (panel header) opens a defaults modal.
- Sets `defaultThreadModel`, `defaultCoordinatorModel`, `defaultPreset` for newly created
  projects, stored under `store.json` `defaults`.
- Never overwrites an existing project's per-project values.

### 5.3 Sidebar label

- Change the panel entry label from "Projects" to "Sensencajo" (locale `en.json` `title`).

### 5.4 Thread summary and hiding

- Each project card header shows `N threads · W working · I idle`.
- Threads are collapsed by default; the list expands on click.
- Threads in `resolved` or `archived` state are hidden from the default list and shown only
  under a collapsed "archived" section, or omitted entirely once 0004 sets the state.

## 6. Tests

- Unit: the settings modal writes only the named fields and reuses model validation; the
  model dropdown lists the catalog with an "inherit" option; global defaults do not
  overwrite per-project values; the sidebar label is "Sensencajo"; the thread summary
  counts working/idle; archived threads are hidden.
- Visual (owner): gear, modal, label, collapse, and light/dark theme.

## 7. Out of scope

- Budget and cost (0006), PR/CI (0005), thread lifecycle (0004), coordinator creation (0002).

## 8. Risks

- The model catalog may not be reachable from the client; fall back to a text field.
- Modal edits must go through the host save path, not a direct `store.json` write, or the
  plugin's in-memory store will overwrite them.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — settings modal + dirs + sidebar label.** The per-project gear, model/preset/memory
  dropdowns, dir add/remove, and the "Sensencajo" label.
- **P2 — global defaults + thread summary.** The global defaults modal and the collapsed
  thread summary with archived threads hidden.
