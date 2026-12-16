# Spec 0014 — Folder picker in project dialogs

- **Status:** ✅ Implemented — phase 1 built 2026-12-16 and checked live by the owner: Browse… in Add project and project Settings opens DSH's own folder picker; its title stays DSH's.
- **Scope:** The Directories group of the Add project dialog and of the project
  Settings modal gets a Browse… button that opens DSH's own folder picker, the
  "Select Workspace Directory" dialog DSH shows when adding a workspace. A picked
  folder joins the list. Typing a path stays. Touches `client.js` only (`DirsGroup`,
  `Page`, the strings); no host, route, command or store change.
- **Related:** 0007 (the dialogs), 0008 (DSH's look), DSH's
  `dsh-host-directory-picker-auto` (the `directory.browser` Factory) and
  `dsh-client-ui-workspace/src/client/contract/slots.ts::DirectoryFlowOwnerProps`.

---

## 1. Summary

A Browse… button beside the typed-path field opens DSH's folder picker; the folder
picked is added to the project's directories at once.

## 2. Motivation

The owner types every project folder by hand, and a typo is a folder that does not
exist: the host refuses it on save, after the dialog is filled in. DSH already has a
folder browser for its own workspaces; sensencajo should use it rather than its own.

## 3. Current state

- `client.js::DirsGroup` renders the project's folders, each with Remove, and a last
  row with a text field and Add. Both `AddProjectModal` (min 0) and `SettingsModal`
  (min 1) use it.
- DSH registers the Factory `directory.browser` in every web page
  (`dsh-host-directory-picker-auto/src/client/index.ts`), forwarding to the
  browse or native picker the host chose at boot. Its props are DSH's directory-flow
  contract: `{ open: boolean, busy: boolean, onPicked(path: string), onCancel(),
  onError(message: string) }`, one outcome per open; DSH's own sidebar renders it with
  `renderFactorySlot('directory.browser', props, { fallback: null })`
  (`dsh-host-directory-picker-auto/src/client/outlet.tsx`).
- Every component registered in a DSH slot receives `renderFactorySlot` among its
  props (`dsh-client-ui-slots/README.md`, "Factory-render share"), so sensencajo's
  `Page` already gets it and drops it.

## 4. Goals / Non-goals

**Goals**

- Pick a project folder in a few clicks, with DSH's own picker.

**Non-goals**

- A picker of sensencajo's own: DSH's handles local and remote hosts already.
- Checking typed paths as they are typed: the host checks them on save, as today.

## 5. Design

### 5.1 Reaching the Factory

`Page` reads `renderFactorySlot` from its props and provides it through a React
context, `FactoryContext`, so `DirsGroup` reaches it from both dialogs without
threading a prop through `ProjectCard` and `SettingsModal`.

### 5.2 Browse…

When the context holds a function, `DirsGroup`'s last row is: the text field,
Browse… (DSH's `folder-open-outline` artwork and the text), then Add. Browse… sets
`picking`. `DirsGroup` renders
`renderFactorySlot('directory.browser', { open: picking, busy: false, onPicked, onCancel, onError }, { fallback: null })`
on every render, so the picker's own dialog opens while `picking` is true.

- `onPicked(path)` adds `path` unless listed, then closes the picker.
- `onCancel()` closes it.
- `onError(message)` closes it and shows `Folder picker failed: <message>` under the
  group, until the next pick or Add.

Without the context function (a page outside DSH's slots, as in tests that do not
pass one), Browse… is not shown and the group works as today.

## 6. Tests

Client, with a fake `renderFactorySlot` that records its calls: Browse… appears
only with the fake; clicking it renders `directory.browser` with `open: true`;
`onPicked('/x')` adds `/x` and closes; a listed folder is not added twice;
`onCancel` closes; `onError('denied')` shows the message.

Live, in DSH: Browse… in Add project and in Settings opens the "Select Workspace
Directory" dialog above sensencajo's dialog; picking a folder lists it.

## 7. Out of scope

- A picker for the memory file path: a file, not a folder, and rarely changed.

## 8. Risks

- **The picker's dialog might open beneath sensencajo's.** Both are DSH dialog
  markup; the live check confirms the stacking. If it is wrong, sensencajo hides its
  own dialog while picking.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Browse… in both dialogs.** Rows 1–3, with the tests in §6.
