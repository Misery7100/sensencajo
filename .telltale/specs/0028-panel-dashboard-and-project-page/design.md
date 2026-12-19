# Spec 0028 — Panel dashboard and project page

- **Status:** ✅ Implemented — phases 1–3 built 2026-12-18 and checked live by the owner: a dashboard of spend, thread and cache cards with hover values, a Threads card (Needs you, In progress, History) whose rows open in place, and a Projects table; a project page with Coordinator and Spend cards (context against Roll over at by turn; 7 days of spend stacked by coordinator and threads), its Threads card, and Quality and Setup cards.
- **Scope:** Replaces the sensencajo panel's stack of project cards with two views
  inside the same DSH main panel:
  - **The dashboard:** stat cards across every project, then one Threads list
    across projects, then a Projects table.
  - **A project page:** reached from the dashboard. It has its own layout: the
    coordinator and spend as large charts, then the project's threads, then
    quality and setup.

  The owner settled the look on a design canvas, artboards "E6 · Dashboard" and
  "E6 · Project page" (https://claude.ai/artifact/PJDi24KoB3jojVhhg6RbP8). Those two
  artboards are the reference for spacing, type and colour; their figures beyond
  test-3's are samples.

  Touches `client.js` (most of the work), `index.js` (the state route and three
  stored facts) and their tests. Contract changes:
  - `store.json` threads gain `lastStatus` and `lastReportAt`.
  - `store.json` projects gain `contextHistory`.
  - `/sensencajo/state` gains, per project, `days` (7 days of cost and cache share)
    and `todayCost`; per thread, `lastStatus`, `lastReportAt` and `step`; and the
    project's `contextHistory`.

  No new routes, commands, message kinds or event types (0001 row 2). The Settings
  dialog, the New thread, Add project, Archive and Delete dialogs, and every route a
  button posts to stay as they are.
- **Related:**
  - Earlier panel specs: 0004 (thread states and archiving), 0006 (usage and its
    cost), 0007 (Settings dialog and panel polish, light and dark checked).
  - The data shown: 0019 (budgets; `project.spend` by local day), 0022 (counters
    and owed reviews), 0025 (queued starts), 0026 (pause and the step cap), 0027
    (coordinator context and rollover).
  - The owner's rule that a button carries a text label and host artwork
    (`client.js::CloseIcon`, `client.js::ChevronIcon`).
  - DSH's icon artwork: `dsh-client-ui-primitives/src/client/icons/artwork.ts`.

---

## 1. Summary

The panel opens on a dashboard:
1. A header with a one-line summary and Add project.
2. Four stat cards: spend over 7 days against the daily budgets, spend by project
   today, threads today, and cache share over 7 days.
3. Threads across every project. What needs the owner sits in its own tinted zone
   above what is in progress. Each row has one action, and one row at a time opens
   in place to show its report and the rest of its actions.
4. A Projects table, 4 to a page, with each project's thread counts, coordinator
   context and today's spend.

A project's Open leads to its page:
- a header with Pause, Settings and New thread;
- a Coordinator card (context over its last turns against Roll over at) and a Spend
  card (7 days against the budget, and the coordinator/threads split);
- the project's threads;
- a Quality card and a Setup card.

Model names leave the rows, and session ids, branches and paths leave the screen
for Copy buttons. Only six actions carry an icon.

## 2. Motivation

The owner's verdict on the current panel (screenshot, 2026-12-18): "not really
good". The card for test-3 shows why. Its rows repeat the full model id
`qwen-token-plan-individual/deepseek-v4.1-flash-1214 · low`, once on the meta line
and again on every thread row. A kept worktree prints its whole path. "Review owed"
is a red word in the middle of a meta line of seven parts. Resolved threads, kept
worktrees and archived projects each sit behind their own fold. Nothing on the card
is bigger or brighter than anything else, so nothing says where to look first.

The canvas went through six rounds:
- **A (needs-you first):** the owner agreed, to avoid a second sidebar.
- **C (list and inspector):** the owner liked its composition.
- **D and E (projects folded, a thread opened in place):** the owner found
  "too much accordions… confusing".
- **E2 (one grid):** fixed the alignment.
- **E3–E5 (tabs, one inbox, drill-down):** the owner combined their ideas into E6:
  stat cards, a projects table with pages, and one list of threads.
- **E6:** refined three times:
  - the project picker beside New thread removed;
  - "Inbox" renamed "Threads", for consistency with the project page;
  - the two groups made explicit;
  - icons on a few actions only;
  - the project page recomposed to differ from the dashboard.

## 3. Current state

- **The page.** `client.js::Page` (`client.js:1314`):
  - It polls `/sensencajo/state` through `usePanelState` (`client.js:390`).
  - It renders a header (title, Add project), a caption ("1 project · 1 thread ·
    0 working"), one `Project` card per unarchived project, and an "Archived
    projects" `Collapsible` holding the archived cards.
  - The CSS is one string, `client.js::CSS` (`client.js:209`), styled with DSH's
    `--dsw-*` variables.
  - Buttons are the local `Button` (`client.js:373`).
  - Icons are paths copied from DSH's artwork (`client.js::CloseIcon`,
    `client.js::ChevronIcon`).
- **The card.** `client.js::Project` (`client.js:1242`) renders, in order:
  1. A head line: name, open/working/idle counts, a paused caption, New thread or
     Unarchive, Pause, Settings.
  2. A meta line: Folders, Preset, Model, Used.
  3. The coordinator as a `Thread` row, with Roll over.
  4. A `Collapsible` of open threads.
  5. Queued rows.
  6. Resolved and Kept worktrees, each a `Collapsible`.
  7. `statsLine`.
- **A thread row.** `client.js::Thread` (`client.js:1189`) shows, on one meta line:
  - its state, check, review owed and branch;
  - its full model and effort;
  - its tokens and usage.

  `CopyId` (`client.js:1036`) and `CloseActions` (`client.js:1163`) follow.
- **What the state route sends.** `index.js::panelState` (`index.js:2640` onward):
  - **Per thread:** `sessionId`, `projectId`, `branch`, `worktree`, `task`,
    `createdAt`, `check` (`{ at, passed, exitCode }`, set at `index.js:2066`),
    `reviewOwed`, `review`, `usage`, live `state`, `model` and `tokens`
    (`liveFields`, `index.js:2625`), and archived or resolved.
  - **Per project:**
    - `stats`, the counters from 0022: `doneReports`, `firstTryPasses`,
      `criteriaNamed`, `criteriaTotal`, `blocked`, `questions`, `reviews`,
      `broken`, `unproven`, `departures`, `rollovers`, `stepCaps`;
    - `coordinator` (with `context` and `contextHigh` from 0027);
    - `usage`, `queued` (with `startsAt`, `model`, `factor`), `budget`,
      `pausedAt`, `pauseReason` and `rollover`;
    - `spend` (today and the week, only when a budget is set).
- **What is stored but not sent.** `project.spend` (`index.js:2319-2336`) folds
  every call by local day, model and peak or off-peak. Each day keeps
  `{ miss, hit, write, out, calls }`, the last 14 days are kept
  (`store.js::periodDays`), and older days are pruned. A day's cost comes from
  `store.js::pricedCost`, and its cache share is `hit / (miss + hit + write)`.
- **What is not stored at all:**
  1. **A report's status.** `reportStatus(summary)` (`index.js:2136`) is counted and
     then lost. The thread keeps the report's text (`thread.lastReport`) and turn,
     but not when it came or what it said. So neither "Asks you" nor "Done 4 min ago"
     can be shown.
  2. **The coordinator's context over time.** `project.coordinatorContext` holds only
     its newest call (0027 row 1).
  3. **A working thread's step.** The pre-step listener (`index.js:1976`) reads
     `payload.step` for the cap and keeps nothing.

## 4. Goals / Non-goals

**Goals**

- One glance answers "what needs me, across every project", and one click acts on it.
- A project page that adds information the dashboard lacks, rather than repeating
  the dashboard.
- One layout grid, one left edge, at most one button per row, and colour only for
  state.
- Every figure shown comes from data sensencajo already has, plus the three stored
  facts in §5.6.

**Non-goals**

- **History past 14 days, or a date picker.** `project.spend` keeps 14 days (0019
  row 2); a longer history is a storage change of its own.
- **Spend by model.** The owner asked for fewer model names on screen, not a model
  breakdown.
- **Editing settings on the project page.** Setup only shows settings; Edit in
  Settings opens the existing dialog.
- **The Settings dialog and the other dialogs.** Restyling them is not asked.
- **Keyboard shortcuts and drag and drop.**

## 5. Design

### 5.1 Two views in one panel

`Page` keeps one piece of view state, `{ view: 'dashboard' }` or
`{ view: 'project', projectId }`, in React state. No URL or route is involved,
since DSH's `main` slot gives the panel one surface.
- **Open** on a project row, or its name, sets the project view.
- The project page's "Sensencajo" back link sets the dashboard.
- A project that disappears from the poll while open (removed) returns to the
  dashboard.

Both views read the same `usePanelState` poll.

Only one thing on either view opens in place: a thread row. Opening a row closes
the row that was open. There are no other folds:
- the project cards and their folds go;
- History is a filter;
- Archived is a link.

### 5.2 The dashboard

1. **Header.** "Sensencajo" (24px) and a caption, "<n> projects · <k> need you ·
   <w> working". "<k> need you" is red and is left out at 0. On the right,
   **Add project**. There is no New thread here, and no project picker: a thread
   is started from its project's page.
2. **Stat cards.** One row of four cards: two fixed widths for the chart cards, the
   rest shared.
   - **Spend, last 7 days.** Today's cost (28px), "today", and a caption:
     "$<week> this week · dashed: $<sum> budget". The caption's budget part is left
     out when no project has a daily budget. A column chart of the last 7 local days
     summed over projects; today's column is the lighter step; a dashed line marks
     the sum of the projects' daily budgets.
   - **Spend by project, today.** One bar per project with spend today, longest
     first, one hue, its name before it and its cost after it. Caption:
     "Coordinators $<c> · threads $<t>".
   - **Threads today.** "<n> done" (28px), counting threads whose `lastStatus` is
     `done` and whose `lastReportAt` falls on today's local day. Then three lines:
     Need you, Working and Queued, each with its count.
   - **Cache.** Today's cache share (28px) "cached", the caption "of input tokens,
     today", a 7-day line, and "7 days: <first>% to <today>%".
3. **Threads.** A card titled "Threads" with an **Open <n> | History <m>** switch.
   Open is the default; History lists resolved and archived threads, newest first.
   Below the switch is a caption naming the filter, "All projects".
   - **Needs you** is a zone with a faint red tint and outline, and a red count
     pill. It holds, in this order:
     1. review owed;
     2. check failed;
     3. asks you (`lastStatus` `question`);
     4. blocked;
     5. rollover due (a coordinator at or past Roll over at);
     6. paused (a project paused for any reason).

     Within one state, rows go oldest first.
   - **In progress**, with a grey count pill, holds working threads, then idle open
     threads with nothing owed, then queued starts by `startsAt`.
   - Each row is the five-column grid of §5.4, plus a project column after the task.
4. **Projects.** A card titled "Projects", captioned "needs you first".
   - **Columns:** Project (name and its first folder's short name), Threads
     ("<k> need you · <w> in progress", or the pause reason in amber), Coordinator
     context (a meter toward Roll over at, amber past it), Today (a meter toward
     the daily budget, or "no budget"), and the action.
   - **Order:** by how many of the project's rows sit in Needs you, most first; then
     by name.
   - **The action:** Resume when paused, Roll over when due, else Open.
   - **Footer:** Archived <n> on the left, which shows the archived projects in the
     table instead, and on the right "<a>–<b> of <total>" with Previous and Next.

The Threads card comes before the Projects card.

### 5.3 The project page

1. **Back link and header.**
   - A "Sensencajo" back link.
   - The project's name (30px).
   - A red "<k> need you" pill and a grey "<w> in progress" pill, each left out at 0.
   - On the right: Pause (Resume when paused), Settings, and **New thread** (primary).
   - Below them, a caption: "<folder> · <preset> preset · <n> threads so far".
     <n> counts the project's threads not removed.
   - An archived project shows Unarchive in place of Pause and New thread.
2. **Two chart cards side by side.**
   - **Coordinator.** Its state ("Idle 12 min" or "Working"), Open session, and Roll
     over only when due. Then "<n>k" (22px) and "of <limit>k context · rolls over at
     <limit>k". Then a line chart of `contextHistory` with a dashed line at Roll
     over at, labelled "Roll over at <limit>k". Caption: "Last <n> turns · rolled
     over <r> times · $<cost> today".
   - **Spend.** Today's cost (22px, amber at 80% of the daily budget, red at it),
     "of $<budget> today · dashed line: daily budget". "$<week> this week" sits at
     the top right. Then the 7-day column chart with the budget line, and a
     two-part bar with a legend: Coordinator $<c> and Threads $<t>, the project's
     usage since it began.
3. **Threads.** The same card as the dashboard's, with History counting this
   project only, and without the project column.

   The coordinator is not a row here, since its card is above. Rollover-due and
   paused rows are left out too: the header and the Coordinator card carry them.
4. **Two cards side by side.**
   - **Quality**, captioned "last 8 done reports":
     - A strip of up to 8 squares, one per thread whose `lastStatus` is `done`, the
       newest 8 by `lastReportAt`. A square is green when the thread's `check`
       passed, amber when it failed, and grey with no check. Each square's tooltip
       says which, and the turn.
     - One sentence: "First-try pass <p> of <done>", and when the project has no
       check command, "no check command is set, so no report could pass one. Set one
       in Settings to measure it."
     - A list: Criteria named "<named> of <total> criteria", Reviews owed (red when
       not 0), Reviews "<reviews> recorded · <broken> broken lines · <unproven>
       unproven".
   - **Setup**, with Edit in Settings at the top right. A two-column list:
     - Folders, Preset, Check command ("none" in grey), Daily budget (with "pause
       when reached: on" or "off"), Weekly budget, Open threads ("up to <n>"),
       Roll over at;
     - Models: "<thread model>, <effort> effort · coordinator <coordinator model>".
       Model names are the catalog's model id without its provider.

### 5.4 A thread row

- **Columns:** state, 136px; task, the rest; signal, 160px; cost, 64px; action,
  112px. On the dashboard a 112px project column follows the task.
- **Alignment:** every row on a page shares the same columns. Costs are
  right-aligned with tabular figures. The page title, the project names and the
  states all start at one left edge.
- **State.** An 8px dot and a word in the state's colour:

  | State | Colour |
  |---|---|
  | Review owed, Asks you, Blocked | red |
  | Check failed, Rollover due, Paused | amber |
  | Working | blue |
  | Idle, Queued | grey; Queued is a ringed dot |

- **Signal:**

  | State | Signal |
  |---|---|
  | Review owed | "Done <ago>" |
  | Check failed | "Exit <code> · <ago>" |
  | Asks you, Blocked | "<ago>" |
  | Working | "Step <n>", or nothing before its first step since sensencajo started |
  | Queued | "Starts <HH:MM> · <factor>×" |
  | Rollover due | "Idle <ago>" |
  | Paused | "Since <HH:MM>" |

  <ago> counts from `lastReportAt` (Done, Asks you, Blocked), `check.at` (Check
  failed) or the coordinator's last turn end (Rollover due): "<1 min ago", "<n> min
  ago", "<n> h ago" or "<n> d ago".
- **Action**, one per row:

  | State | Action |
  |---|---|
  | Review owed | Review, the primary button |
  | Check failed | See failure |
  | Asks you, Blocked | Open session |
  | Rollover due | Roll over |
  | Paused | Resume |
  | Queued | Cancel, quiet |
  | Working, Idle | none |

  - **Review** opens the thread's session, where its change can be read. It sends
    and records nothing; the review itself stays the coordinator's (0022).
  - **See failure** opens the row with the check's exit code and the end of its
    output, as the report has it.
- **The task** is a button that opens the row. An opened row gets a faint
  background, a bolder task and a detail block under the task column:
  1. the last report's text with its Status line removed;
  2. each criterion with a green check when named, or a grey dash;
  3. a caption: "Turn <n> · <tokens> tokens · <share>% cached · context <k>",
     plus "no check command set" when there is none;
  4. **Open session**, quiet Copy branch, Copy path and Copy ID, and on the right
     Resolve and Archive.
- **Not on any row:** the model and effort, the session id, the branch, the
  worktree path, and Message (the owner: "simpler to open corresponding session").

### 5.5 Buttons and icons

- **Three weights:**
  - **Primary** (filled, light): New thread, and Review. Never more than one in a
    row.
  - **Outline:** most actions.
  - **Quiet** (text only, no border): Copy branch, Copy path, Copy ID, Cancel,
    Edit in Settings, Archived <n>, Previous and Next.
- **Icons go on six actions only,** each from DSH's artwork, with its paths copied
  into `client.js` as `CloseIcon` is:

  | Action | Icon |
  |---|---|
  | Add project, New thread | `plus-outline` |
  | Open session (it leaves the panel) | `right-up-outline` |
  | Roll over | `refresh-outline` |
  | Resume | `play-outline` |
  | Pause | `pause-outline` |
  | Settings | `settings-outline` |

  A project's Open ends in `chevron-right-outline`. No other button gets an icon,
  and every icon sits before a text label.

### 5.6 The data

- **The report's status and time.** When a report is recorded (`index.js::wake`,
  where `status` is computed, `index.js:2136`), the thread stores `lastStatus` (`done`, `blocked`,
  `question`, `working` or `unknown`) and `lastReportAt` (ms). A step-capped turn
  stores `working`, as its report says (0026 row 10). Threads reported before this
  spec have neither and show no signal time until their next report.
- **The coordinator's context history.** At each coordinator `turn/end` that has a
  `coordinatorContext`, the project appends it to `contextHistory`, keeping the last
  12 values. A rollover's switch empties it.
- **The live step.** The pre-step listener records `payload.step` per thread session
  in an in-memory map, cleared at `turn/end`.
- **The state route gains:**
  - per project: `days`, the last 7 local days oldest first, each
    `{ day, cost, cacheShare }`; `todayCost`; and `contextHistory`;
  - per thread: `lastStatus`, `lastReportAt` and `step`.

  `days` and `todayCost` are priced for every project, with or without a budget.

### 5.7 Charts

- **Colours.** One hue for every bar, line and meter:
  - `#338ced` on dark (`#257de0` on light), with today's column one step lighter
    (`#7AAAFF`; `#5b9cf0` on light);
  - the Spend card's two-part bar uses slot 2, `#e76624` on dark (`#f47230` on light),
    beside slot 1;
  - the pair passed the dataviz validator on DSH's dark card surface `#232324`
    (CVD ΔE 11.1, normal-vision 21.1, contrast ≥ 3:1).
- **Marks.** Columns have 4px rounded tops on a baseline. Lines are 2px, ending in
  an 8px dot ringed in the card colour. Budget and threshold lines are dashed. Axis
  labels are day initials, today's in the primary text colour. There are no
  gridlines.
- **Hover.** Every column, point and bar segment has a native tooltip
  (`<title>`, or `title`) with its day or name and its value.
- **Text.** Values sit in captions and tooltips, never on every mark; the hero
  figure gives today's.
- **Narrow panels.** Below 1000px the stat cards wrap two to a row. Below 720px:
  - the dashboard's project column and the table's context column hide;
  - the project page's two-card rows stack.

## 6. Tests

- **`test/routes.test.js`:**
  1. `/sensencajo/state` sends `days` (7 entries, oldest first, the right local days,
     cost and cache share from a seeded `project.spend`), `todayCost` without a
     budget, and `contextHistory`.
  2. A thread's `lastStatus` and `lastReportAt` are sent after a report.
- **`test/report.test.js` (or where reports are tested):**
  1. A done, a question and a step-capped report store `done`, `question` and
     `working` with a time.
  2. A coordinator's turn end appends to `contextHistory`, capped at 12.
  3. A rollover's switch empties it.
- **`test/client.test.js`:**
  1. The dashboard renders the four stat cards, Threads before Projects, and the
     Needs you rows in §5.2's order.
  2. A rollover-due and a paused project appear as rows with Roll over and Resume.
  3. Projects sort by needs-you count and page 4 at a time.
  4. Opening a row closes the other.
  5. Open goes to the project page and back returns.
  6. The project page shows the Quality strip from `check` and `lastStatus`, the
     "no check command" sentence, and the Setup list.
  7. No row renders a model id, a session id or Message.
  8. Each of the six icon buttons has its icon and label, and no other button has an
     icon.

## 7. Out of scope

- **A cross-project filter on the Threads list beyond "All projects".** The project
  page is the filter. A chip on the dashboard can come later if the owner asks.
- **Per-thread charts.** A thread's numbers stay in its opened row.
- **Light-theme artboards.** The build uses the panel's existing `--dsw-*` variables
  and §5.7's light steps, and is checked in both themes as 0007 was.

## 8. Risks

- **Width.** DSH's main panel can be narrower than the 1280px artboards. §5.7's
  breakpoints cover it, and the live check opens the panel at a narrow window.
- **Poll size.** `days` and `contextHistory` add about 1 KB per project to each
  poll, next to `rules`, which is already larger (`index.js:2686`).
- **Old threads.** Threads with no `lastStatus` show as idle with no signal until
  their next report, so a question asked before this ships does not appear as
  "Asks you".

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The data.** §5.6, rows 19–22. About 2 hours. Live check: in a scratch
  thread on test-3, end with "Status: question", then read `/sensencajo/state` and
  see `lastStatus: "question"`, a `lastReportAt`, 7 `days` and the coordinator's
  `contextHistory` growing by one per turn.
- **P2 — The dashboard.** §5.1, §5.2, §5.4, §5.5, §5.7, rows 1–14, 23–25. About a day.
  Live check:
  1. Open the panel and see the stat cards, then Threads with test-3's review owed
     in the Needs you zone, then Projects.
  2. Open a thread row and use Copy branch.
  3. Narrow the window below 720px.
- **P3 — The project page.** §5.3, rows 15–18. About half a day. Live check: Open
  test-3, see its Coordinator and Spend charts, its threads, the Quality strip
  saying no check command is set, and Setup; then use the back link.
