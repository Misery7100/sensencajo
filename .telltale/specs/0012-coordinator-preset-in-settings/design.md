# Spec 0012 — Coordinator preset in settings

- **Status:** ✅ Implemented — phase 1 built 2026-12-16 and checked live by the owner: a Coordinator preset in the project Settings dialog and a default for it in DSH Settings › Sensencajo; a running coordinator keeps the preset it started with.
- **Scope:** A coordinator's agent preset becomes a setting: a global default in DSH
  Settings › Sensencajo that new projects copy, and a per-project field in the project
  Settings modal, both read when a coordinator starts. Touches `index.js`
  (`globalDefaults`, `setDefaults`, `addProject`, `editProject`, `editRequest`,
  `panelState`) and `client.js` (`PresetField`, `SettingsModal`, `DefaultsSection`).
  Contract changes: `POST /sensencajo/defaults` accepts `defaultCoordinatorPreset`,
  `POST /sensencajo/project` accepts `coordinatorPreset`, `GET /sensencajo/state`
  carries both; `store.json` gains `defaults.defaultCoordinatorPreset`, still format 1.
  Not covered: changing the preset of a coordinator that is already running.
- **Related:** 0002 (coordinators), 0007 rows 18, 24, 25, 27 (presets and defaults),
  0008 row 19 (the Sensencajo settings page), 0010 row 15 (Start coordinator uses the
  stored coordinator defaults).

---

## 1. Summary

The project Settings modal gets a Coordinator preset dropdown beside Thread preset, and
DSH Settings › Sensencajo gets a default for it that new projects copy. Start
coordinator, and `/sensencajo project coordinator` without `preset=`, start the
coordinator on that preset.

## 2. Motivation

The owner's live check of 0010 found a coordinator started from the panel always runs
DSH's configured default preset. Its preset can be chosen only with
`/sensencajo project coordinator <id> preset=<id>` (0007 row 18), which the Start
coordinator button never passes (0010 row 15), and a new project's
`coordinatorDefaults.preset` starts empty (0007 row 27).

## 3. Current state

- `index.js::globalDefaults` returns `defaultThreadModel`, `defaultCoordinatorModel`,
  `defaultPreset`; `setDefaults` accepts those three keys.
- `index.js::addProject` stores `coordinatorDefaults` `{ preset: '', provider, model,
  reasoningEffort: '' }` only when the default coordinator model is not empty.
- `index.js::editProject` keeps `coordinatorDefaults.preset` when the coordinator
  model changes; `EDITABLE` has no key for the preset.
- `index.js::createCoordinator` starts the coordinator on `options.preset ??
  coordinatorDefaults.preset`, empty meaning DSH's configured default.
- `client.js::PresetField` is labelled Thread preset; `SettingsModal` and
  `DefaultsSection` each show one.
- DSH changes a session's preset only while it is blank
  (`dsh-api-session-controller` `agent.ts` `reuseSetup`), and a coordinator stops
  being blank at its brief (0010 row 18): a running coordinator's preset is fixed.

## 4. Goals / Non-goals

**Goals**

- Choose a coordinator's preset in the project Settings modal before it starts.
- Set the preset new projects' coordinators get, in DSH Settings › Sensencajo.

**Non-goals**

- Changing a running coordinator's preset: DSH has no call for it.
- A coordinator preset in `/sensencajo project edit`: the coordinator model is not
  there either; `project coordinator preset=` covers the command.

## 5. Design

### 5.1 Global default

`store.json` `defaults.defaultCoordinatorPreset` (string, `''` meaning DSH's
configured default preset). `POST /sensencajo/defaults` accepts it, checked like
`defaultPreset`. `project add` copies it into `coordinatorDefaults.preset`.

### 5.2 Project field

`POST /sensencajo/project` accepts `coordinatorPreset` (string), checked against the
preset registry, stored in `coordinatorDefaults.preset` with the coordinator model kept.
A project that has a coordinator refuses it: `project <id> already has a coordinator;
its preset is set when it starts`.

### 5.3 Panel

The Settings modal's Project group shows Coordinator preset after Thread preset, the
same dropdown. With a coordinator, the row shows the preset it started with as text and
the hint `The running coordinator keeps the preset it started with.` DSH Settings ›
Sensencajo shows Coordinator preset after Thread preset.

## 6. Tests

- Host: the default is checked, stored and copied by `project add`; an existing
  project keeps its value; the project field is checked, stored with the model kept,
  refused once a coordinator exists, and used by Start coordinator.
- Client: the modal sends only a changed coordinator preset; with a coordinator the row
  is text; the settings page saves the new default.

## 7. Out of scope

- Replacing a running coordinator to change its preset: no spec covers replacing a
  coordinator yet (0002 row 17 leaves it to project editing).

## 8. Risks

- A preset removed from the registry after it was stored: Start coordinator then fails
  with the registry's error, as a stored thread preset does at spawn. Accepted.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — coordinator preset.** §5.1–5.3, host and panel. Rows 1–4.
