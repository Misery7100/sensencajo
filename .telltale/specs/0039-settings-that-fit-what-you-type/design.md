# Spec 0039 — Settings that fit what you type

- **Status:** 🚧 In progress — phase 1 built 2026-12-21: project Settings is 800 px wide; each folder has one card with its Check command in a multi-line monospace editor, and its Check files and Skip review one glob per line, newlines and commas both accepted. Next: the owner's look after a DSH restart.
- **Scope:** The project Settings dialog is 560 px wide, and every text field
  sits beside its label at 240 px. A check command like forze's (about 400
  characters) or a list of globs cannot be read or edited there. This spec
  makes the dialog wider and gives each folder's check command, check files and
  skip review globs one card, with fields as wide as the card:
  - **The dialog** is wider; other dialogs keep their size.
  - **Each folder** gets one card headed by its path, holding its Check command,
    Check files and Skip review.
  - **The check command** is a multi-line monospace editor.
  - **Glob lists** take one glob per line, as well as commas.

  It touches:
  - `client.js`: the Modal component, the project Settings groups, styles,
    strings.
  - `index.js`: the globs parser of the project edit route.
  - tests.

  Contract changes:
  - `changes.checkFiles[dir]` and `changes.reviewSkip[dir]` may separate globs
    with newlines as well as commas.
  - A check command may hold newlines, which the shell reads as it reads them
    in a script.

  Not covered:
  - Running a check from Settings (§7).
  - Settings › Sensencajo, the host's own settings page, whose width DSH sets.
- **Related:**
  - 0016 row 1 (the check command is the owner's), row 7 (the Checks group).
  - 0034 row 1 (check files are the owner's), row 7 (the Check files input).
  - 0037 row 2 (skip globs are the owner's), rows 3 and 17 (the Reviews
    group).
  - 0011 row 5 (Standing rules field).
  - `client.js` `Modal`, `Row`, `Group`, `.sensencajo-modal`,
    `.sensencajo-input`.

---

## 1. Summary

The project Settings dialog grows to 800 px. The Checks and Reviews groups
become one **Checks and reviews** group with a card per folder. Each card holds
the folder's Check command in a monospace editor of 3 to 12 lines, and its
Check files and Skip review globs in monospace editors that show one glob per
line. Labels and hints sit above each field, so every field is as wide as the
card. Nothing about who may set these values changes.

## 2. Motivation

- **forze's check command** is about 400 characters: proxy unsets, three
  environment variables, an absolute venv path, pytest markers. In a 240 px
  single-line input about 30 characters show at once, so the owner edits it
  blind.
- **Glob lists** are comma-separated in the same 240 px input. Five globs
  already scroll.
- **Each folder's settings are split** across two groups: Checks holds the
  command and check files, Reviews (0037) holds Skip review, each repeating the
  folder path.
- **The labels repeat long paths.** 'Skip review: /home/…/Morze/forze' takes
  the row's whole left half.

## 3. Current state

- **`Modal`** (`client.js:673`) renders `.sensencajo-modal`, styled
  `width: min(560px, 100%)` (`client.js:526`). Every dialog uses it: project
  Settings, Add project, Archive and its confirmations.
- **`Row`** (`client.js:619`) puts the title and hint left and the control
  right. `.sensencajo-input` is 240 px wide (`client.js:515`);
  `[data-grow]` and `.sensencajo-srow[data-column]` exist for full width
  (`client.js:516-518`). Standing rules already uses a column row and a
  textarea (`client.js:1170`).
- **Checks group** (`client.js:1193`): per folder, a Row titled with the path
  and a command input (placeholder 'npm test'), then a Row 'Check files' with a
  globs input (0016 row 7, 0034 row 7).
- **Reviews group** (`client.js:1208`): per folder, a Row 'Skip review: {dir}'
  with a globs input (0037 rows 3 and 17).
- **Saving** sends `changes.checks[dir]` as the trimmed text and
  `changes.checkFiles[dir]` / `changes.reviewSkip[dir]` as globs joined with
  ', ', only when they differ from the stored values (`client.js:845-860`).
- **The route** splits globs on commas, trims them and drops empty ones
  (`index.js:556-560`), and stores arrays. `checkOf` (`index.js:185`) reads a
  command as any non-blank string.
- **No monospace font** is used in a field; DSH exposes `--dsw-font-mono`.

## 4. Goals / Non-goals

**Goals**

- Read and edit a 400-character command without scrolling sideways.
- One place per folder for everything that folder runs and skips.
- No change to what is stored, beyond newlines as separators.

**Non-goals**

- **New settings.** This spec moves and widens fields; it adds none.
- **Running a check from Settings.** See §7.
- **Syntax checking the command.** The shell is the judge; the done gate
  already reports a failing command with its output.

## 5. Design

### 5.1 The dialog

- `Modal` takes `wide`. A wide dialog is `width: min(800px, 100%)`; every other
  dialog stays `min(560px, 100%)`.
- Only project Settings passes `wide`.

### 5.2 The folder card

- The Checks and Reviews groups are replaced by one group, **Checks and
  reviews**, placed where Checks is today. Its hint: 'What sensencajo runs and
  skips in each folder. Only you set these.'
- One card per saved folder still in the form, in the project's folder order,
  headed by the folder path in monospace. A folder added in this save gets its
  card once saved, as today.
- Inside, three fields, each with its label and hint above it and the field at
  the card's full width:
  1. **Check command**: hint 'Runs in a thread's worktree when the thread
     reports done. It must exit 0; with several lines, the last line's exit
     code counts.'
  2. **Check files**: hint 'Files the check depends on, one glob per line. A
     thread that changes one is sent back before its check runs, unless its
     scope names the file.'
  3. **Skip review**: hint 'Files whose changes alone owe no new review once a
     thread has had one, one glob per line.'
- Each field's `aria-label` is '{label}: {dir}', so a screen reader still hears
  which folder.

### 5.3 The editors

- **Check command:** a textarea, monospace (`--dsw-font-mono`), 3 rows,
  growing with its text to 12, then scrolling. Long lines wrap. No spell check,
  no autocorrect, no autocapitalize. Placeholder 'npm test'.
- **Newlines in a command** are kept. The route stores the text trimmed at both
  ends, as today; inner newlines reach the shell unchanged.
- **Check files and Skip review:** a textarea, monospace, 2 rows, growing to 8.
  It shows the stored globs one per line. Placeholders
  'vitest.config.*\ntest/baseline/**' and 'CHANGELOG.md\ndocs/**'.
- **Saving globs:** the form splits the text on commas and newlines, trims,
  drops blanks, and sends them joined with ', ' only when they differ from the
  stored list, as today. The route splits on commas and newlines too, so a
  newline-separated string from any other caller is read the same way.

### 5.4 Strings

New: `checksReviewsTitle` 'Checks and reviews', `checksReviewsHint`,
`checkCommandLabel` 'Check command'. Changed: `checkFilesHint` and
`reviewSkipHint` say 'one glob per line'. Removed: `reviewSkipLabel`'s
'{dir}' (the card names the folder).

## 6. Tests

1. Project Settings renders `.sensencajo-modal[data-wide]`; Add project and the
   archive dialog do not.
2. One card per saved folder in the form, headed by its path, holding three
   textareas labelled '{label}: {dir}' in the order command, check files, skip
   review.
3. Stored globs show one per line; editing with newlines and commas sends the
   joined list; an edit that only reorders whitespace sends nothing.
4. A multi-line command is sent and stored with its inner newline, trimmed at
   the ends.
5. The route splits 'a\nb, c' into ['a', 'b', 'c'] for checkFiles and
   reviewSkip.

## 7. Out of scope

- **Run the check from Settings** ('Run now', showing exit code, time and the
  last lines). Useful for checking a command fits `checkTimeoutMs` in DSH's own
  shell. Not here: a thread's check runs under its session's sandbox policy
  (`index.js:2377`), and Settings has no session, so a run from Settings would
  not prove the thread's run works. It needs its own spec once that is settled.
- **A command per stage** (lint, unit, integration). One check command per
  folder stays.

## 8. Risks

- **A failing line before the last one passes the check.** The shell's exit
  code is the last line's, so `pytest` followed by `echo done` always passes.
  The hint says so; the owner writes `&&` or `set -e` when an earlier line must
  stop the run. sensencajo does not rewrite the owner's command. Accepted.
- **800 px on a narrow window** falls back to the window's width, as 560 px
  does today.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — Wider dialog and folder cards.** All of §5, rows 1–6.
