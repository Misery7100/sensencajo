# Spec 0008 — Panel UI: DSH look and main-screen UX

- **Status:** 🚧 In progress — phases 1–2 built 2026-12-16, with fixes from the owner's live review: DSH-styled controls, a Sensencajo page in DSH Settings for the defaults, two-line project cards, rows that open their session and copy its id, New thread and Add project dialogs; live check of light and dark and of opening a blank coordinator (§6) pending.
- **Scope:** The sensencajo client takes on the host's look. Its controls copy the markup and
  CSS of DSH's own controls. Global settings moves into the DSH Settings window as a page. The
  project settings modal is restyled. The main screen gets a clearer card header and thread
  rows, opens a session when its row is clicked, and gains buttons for starting a thread and
  adding a project. Touches `client.js`, `index.js` and the tests. Adds two owner-only host
  routes, `POST /sensencajo/thread` and `POST /sensencajo/projects`; no other contract
  changes. It does not change what the 0007 settings edit, how they are checked, or how they
  are stored.
- **Related:** 0001 row 5 (LOCKED: a single lazy factory with no Harness Client package
  import), 0007 (the settings and defaults this restyles; its rows 8–30 keep their behaviour),
  0004 (thread lifecycle). Host sources the copies come from:
  `@deepseek-ai/dsh-client-ui-primitives/src/client` (`Modal`, `Button`, `Input`, `Menu`,
  `MenuSurface`, `settings-form/`). Host rules: `dsh-doc/references/practices.md` items 6 and
  36.

---

## 1. Summary

The panel looks and behaves like the DSH Settings window. It uses the same row layout, pill
dropdowns, buttons and dialog chrome, copied from DSH's own control sources. Global settings
becomes a "Sensencajo" page inside DSH Settings. On the main screen:

- each card shows its name and counts first, with the directories below;
- each thread row shows its task first, with the session id moved behind a copy action;
- a click on a row opens that session;
- "New thread" and "Add project" buttons replace typing slash commands.

## 2. Motivation

The owner reviewed the live panel on 2026-12-16 against the DSH Settings window. Problems
seen:

- **The modal reads as foreign.** It has native `<select>` controls and a stacked form, while
  DSH uses pill dropdowns and rows with the label on the left and the control on the right,
  grouped in bordered cards. Only colour tokens were copied (0007 p1). DSH's own rule
  (`practices.md` 36) says to copy the markup, CSS and behaviour from the primitive's source.
- **The card header is one overflowing line:** name, two absolute paths, two chips and the
  counts.
- **Thread rows lead with metadata.** The full session id is the longest text on the row, and
  "not loaded" is printed on every row after a restart.
- **The coordinator cannot be found in DSH.** The workspace list hides blank sessions ("other
  blank rows remain hidden", `dsh-client-ui-workspace/README.md:34`). A coordinator has no
  turn until its first report, so nothing in DSH leads to it.
- **Every action is a slash command.** Starting a thread or adding a project means typing
  `/sensencajo …` in some session.

## 3. Current state

- `client.js` is one lazy factory: `Modal`, `ModelField`/`PresetField` (native `select`),
  `Footer`, `SettingsModal`, `DefaultsModal`, `Collapsible`, `Thread`, `Project` and `Page`,
  styled by a `CSS` string of `sensencajo-*` classes over `--dsw-alias-*` tokens.
- `Page` renders the header with a "Global settings" button that opens `DefaultsModal`
  (0007 row 31).
- `Project` renders the header line (`sensencajo-project-head`) and the coordinator row.
- `Thread` renders a meta line: branch, model or "not loaded", tokens, session id.
- `index.js` serves `GET /sensencajo/state|models|presets` and `POST
  /sensencajo/project|defaults` through `jsonPost`, which allows only the owner and only JSON.
- `spawnThread(caller, { projectId, dir, task })` and `addProject({ name, dirs, options })`
  exist; today only the command and the coordinator tool call them.
- The four threads in the owner's store all have the task text `"…"`. That is the stored
  data, not something the panel produced (see §7).

## 4. Goals / Non-goals

**Goals**

- Panel and dialogs that match DSH's controls in light and dark themes.
- Global settings in DSH Settings.
- A main screen that reads task-first and opens sessions.
- Common actions available without slash commands.

**Non-goals**

- Importing DSH UI packages at runtime: forbidden by `practices.md` 36 and 0001 row 5.
- Changing what the settings edit or how they are checked: owned by 0007.
- Resolving or archiving threads: owned by 0004.

## 5. Design

### 5.1 Controls copied from DSH

Each control copies the markup, CSS and keyboard behaviour of its host primitive from
`dsh-client-ui-primitives/src/client`, renamed under `sensencajo-`, keeping only `--dsw-*`
token references:

| Control | Source |
|---|---|
| dialog chrome (title row with close ×, content, footer actions) | `Modal.tsx`, `Modal.module.css` |
| buttons (primary, secondary, ghost, icon) | `Button.tsx`, `Button.module.css` |
| text inputs | `Input.tsx`, `Input.module.css` |
| dropdowns | `Menu.tsx`, `MenuSurface.tsx`, `Menu.module.css` (row 2) |
| setting rows and groups | `settings-form/fields.module.css`, `SettingsForm.module.css` |

Behaviour users rely on is kept: Modal focus and Escape handling, and keyboard navigation in
menus.

### 5.2 Settings row layout

Both settings surfaces use the DSH row layout:

- each row has a label with an optional one-line hint on the left and the control on the
  right;
- rows sit in a bordered group card, separated by dividers;
- groups have section headings ("Models", "Project").

Directories are a group of rows, one per directory: the path, with a remove button on the
right. A last row holds the add field.

### 5.3 Global settings in DSH Settings

- The client registers `settings.section` with id `sensencajo`, label "Sensencajo" and an
  order after the built-in pages.
- It registers a `settings.section.icon` with the same id, so the page shows the cog from 0007
  p2#8.
- The page renders the three defaults of 0007 row 24 as rows (§5.2) and saves through `POST
  /sensencajo/defaults` (0007 row 25).
- This replaces the defaults modal of 0007 row 31. Whether the header button stays depends on
  row 5.

### 5.4 Card header

Line 1 holds the project name, the thread summary (0007 row 29) and the "Settings" button.
Line 2, muted, holds:

- each directory as its folder name, with the full path in a tooltip;
- the preset;
- the thread model.

### 5.5 Thread and coordinator rows

Line 1 holds:

- the status dot;
- the task on one line, cut with an ellipsis, full text in a tooltip;
- the state.

Line 2, muted, holds the branch, the model and the tokens. The session id is not shown as
text; a row action copies it.

A session that isn't loaded shows a hollow dot with the tooltip "Not loaded" instead of
printed text. The coordinator row reads "Coordinator" in place of a task.

The dot is:

- `--dsw-alias-state-business-primary` with a pulse while working (no pulse under
  `prefers-reduced-motion`);
- `--dsw-alias-label-tertiary` when idle;
- a hollow ring when not loaded.

### 5.6 Open a session from the panel

A click on a thread or coordinator row, or Enter on the focused row, opens that session in
DSH's main view. Each row is a button with the accessible name of its task. The mechanism is
row 9.

For a new coordinator this is the only way in, because DSH hides blank sessions (§2).

### 5.7 Action buttons

- **"New thread"** on each card opens a dialog with:
  - a directory dropdown, shown only when the project has more than one directory;
  - the task as a multi-line text field.

  It posts `{ projectId, dir, task }` to `POST /sensencajo/thread`, which calls `spawnThread`
  with the user as caller. A blank task is refused with `task must not be empty`.
- **"Add project"** in the page header opens a dialog with the name and directories (rows as
  in §5.2). It posts `{ name, dirs }` to `POST /sensencajo/projects`, which calls
  `addProject` with no options, so the global defaults are copied (0007 row 23).

Both routes go through `jsonPost`: owner only, JSON only, 64 KiB, `400 { error }` on a refused
request.

## 6. Tests

- Unit (client, through the test hook runtime):
  - the dropdown opens, moves with the arrow keys, selects with Enter and closes with Escape;
  - setting rows render label, hint and control;
  - the card header puts the folder names on line 2 with the full path as `title`;
  - a thread row shows the task first and no session id text, and copying gives the id;
  - a click on a row calls the opener with its session id;
  - the dialogs post the expected bodies.
- Unit (host):
  - `POST /sensencajo/thread` and `POST /sensencajo/projects` allow only the owner and only
    JSON, and refuse a blank task or a bad directory;
  - a project added through the route copies the defaults.
- Visual (owner): every surface in light and dark, side by side with DSH Settings.

## 7. Out of scope

- **The `"…"` task text.** The store holds it as written by whoever spawned the threads. If
  the coordinator's spawn tool sent it, that is a 0002 question, to be traced in that
  coordinator's session log.
- **Thread lifecycle actions** (resolve, archive, delete): 0004.
- **Reordering or grouping projects:** no request yet.

## 8. Risks

- **Copied CSS drifts when DSH restyles its primitives.** Accepted: colours follow through the
  tokens, and a later copy updates the layout.
- **`settings.section` changes or disappears.** The page vanishes from DSH Settings. The host
  README documents the slot as the canonical contract, so this is accepted.
- **No client API opens a session (row 9).** The fallback in row 9 applies, and the row says
  which one shipped.
- **Spawning from the panel starts real work on a model.** The dialog needs an explicit
  submit, and the route allows only the owner.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — DSH look.** Covers §5.1–5.3: the copied controls, the settings row layout, the
  restyled project modal, and Global settings in DSH Settings. Settles rows 1–5.
- **P2 — Main screen.** Covers §5.4–5.7: the card header, thread rows, opening a session, and
  the New thread and Add project actions with their routes. Settles rows 6–11. Waits on P1's
  controls.
