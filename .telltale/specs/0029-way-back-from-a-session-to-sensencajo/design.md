# Spec 0029 — Way back from a session to Sensencajo

- **Status:** ✅ Implemented — phase 1 built 2026-12-20 and checked live by the owner: every
  thread and coordinator session shows "‹ <project>" in DSH's session header; it opens that
  project's page in Sensencajo, with a thread's own row opened and scrolled into view (on
  History when it is closed).
- **Scope:** A button in DSH's session header, on every session sensencajo owns (a
  thread, the project's coordinator, a previous coordinator). It names the project
  and leads back to that project's page in the panel. From a thread, the button
  opens that thread's row. Touches `client.js` (one slot registration, one header
  component, `kept`, `ThreadsCard`'s first state) and `index.js` (one read-only
  route), with tests in `test/client.test.js` and a server test. Contract change: a
  new route, `GET /sensencajo/session?id=<sessionId>`. Not covered: DSH's sidebar,
  subagent sessions, a navigation history, keyboard shortcuts.
- **Related:** 0028 (the dashboard and project page this leads back to; its p0#6
  records the owner's live check item 8, which this spec answers), 0028 rows 13 and
  14, 0001 row 5 (the client is one lazy factory), 0013 (one DSH workspace per
  project), 0027 row 9 (previous coordinators stay the project's).

---

## 1. Summary

Every session sensencajo owns gets a button in DSH's session header, next to the
title. It shows DSH's chevron-left icon and the project's name ("‹ test-3"). Clicking
it selects the Sensencajo panel on that project's page. From a thread, that thread's
row is opened and scrolled into view, on the History tab when the thread is resolved
or archived, so Resolve, Archive and Review are one click away. Other sessions show
nothing. One read-only route tells the button whose session it is in.

## 2. Motivation

In the owner's live check of 0028 P2 (2026-12-18), item 8 read: "there no way back
from session to sensencajo (separate thing to solve in session UI later as another
spec)". The panel sends the owner into sessions all the time (Open session, Review,
Start coordinator). Dogfooding on real repositories, planned next (0022 p0#9), will
do this many times a day.

DSH has no way back of its own:
- No back or history stack exists in DSH's layout or workspace services.
- The header breadcrumb lists only a session's ancestry (parent, fork, subagent).
- The only route back is the Sensencajo row in the sidebar's panel list.

That row can be out of reach:
- The panel list shares a scroll area with the session tree, and scrolling moves it
  away first.
- With one workspace per project (0013), the tree grows by one row per thread.
- On a collapsed or narrow sidebar the row is hidden.
- An unpinned row is hidden.

(Sources: `dsh-client-ui-sidebar/src/client/SidebarRoot.tsx:388-431`, the sidebar
README:91, `AppFrame.tsx:193,209`; DSH package paths are under
`~/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/`.)

Even when the row is visible, it shows the panel as it was last left, not the
project the session belongs to.

## 3. Current state

- `client.js`, the factory's `apply` (about line 2165), registers:
  - `sidebar.panellist` with id `sensencajo`;
  - `main`, keyed `sensencajo`, which injects `openSession` as
    `ctx.uiWorkspace.openSession(sessionId)`.
  - `inject` is `['slots', 'locale', 'uiWorkspace', 'layout']`.
- `ctx.uiWorkspace.openSession` makes the session the main view and calls
  `selectPanel(null)` (`dsh-client-ui-workspace/src/client/navigation.ts:574-598`).
  It does not switch workspaces.
- `ctx.layout.selectPanel(id)` shows a registered panel again; the open session is
  left alone (`dsh-client-ui-layout/src/client/service.ts:72-78`).
- `kept` (client.js, about line 995) holds `view` (`{ view: 'dashboard' }` or
  `{ view: 'project', projectId }`), so the page comes back on the view it left
  when DSH remounts it.
- `ThreadsCard` keeps `history` (the Open/History switch) and `opened` (the opened
  row's key, a thread's session id) in React state. Both start empty on every mount.
- DSH's header seats are declared in
  `dsh-client-ui-conversation/src/client/contract/slots.ts`.
  `conversation.session.header.actions` is a list slot in session scope:
  - its `inject` factory receives the session id;
  - it renders next to the title (`ConversationSession.tsx:214-216`);
  - it is hidden while the session is blank;
  - existing entries: agent-preset (order -10), which DSH describes as "static
    session context", and the sidebar terminals (order 0).
- `index.js::rootOwner(sessionId)` already maps a session to its owner:
  - a thread not removed maps to its record;
  - the project's coordinator or a previous coordinator (`previousCoordinators`)
    maps to the project.
- `/sensencajo/state` sends every project with its threads. It does not send
  previous coordinators.

## 4. Goals / Non-goals

**Goals**

- From any session sensencajo owns, one click back to its project's page.
- From a thread, land on that thread's row, opened.
- Nothing changes in sessions sensencajo does not own.

**Non-goals**

- Changing DSH's sidebar: its scroll, pins or collapse are DSH's.
- A back stack across panels and sessions: DSH keeps none, and one button answers
  the case the owner hit.
- Subagent sessions: DSH's breadcrumb already leads from a subagent to its parent
  session, which has the button.

## 5. Design

### 5.1 The route

`GET /sensencajo/session?id=<sessionId>`, registered the way `/sensencajo/state` is.

- For a thread that is not removed (`removedAt` unset), in any state:
  `200 { projectId, name, kind: 'thread' }`.
- For a project's coordinator or a previous coordinator:
  `200 { projectId, name, kind: 'coordinator' }`.
- For anything else, a removed thread included:
  `404 { error: 'not a sensencajo session' }`.

`name` is the project's name. The route reads `store.data` through the same lookup as
`rootOwner` and changes nothing.

### 5.2 The header button

The factory registers `conversation.session.header.actions` with id `sensencajo`
and order `-20`, left of agent-preset's -10, so the way back sits nearest the
title. Its `inject` receives the session id and gives the component
`{ sessionId, t, back }`.

The component reads the route once per mount.
- **Owned session:** it renders one DSH `Button`, size `sm`, quiet (no border):
  - DSH's `chevron-left-outline` icon, its path copied from DSH's artwork as
    `CloseIcon`'s is, then the project's name;
  - a name longer than 160px is cut with an ellipsis;
  - `aria-label` and `title` both read `Back to <name> in Sensencajo`.
- **404, or any failed read:** it renders nothing. There is no retry; the next
  mount reads again.

The label is the project's name and nothing else: no session id, model or branch
(0028 row 13).

### 5.3 Landing

`back({ projectId, kind, sessionId })`:

1. Sets `kept.view = { view: 'project', projectId }`.
2. For a thread, sets `kept.focus = sessionId`.
3. Calls `ctx.layout.selectPanel('sensencajo')`.

When `ThreadsCard` mounts with `kept.focus` set to one of its rows:
- `opened` starts as that key;
- `history` starts true when the row is among the History rows;
- the row is scrolled into view;
- `kept.focus` is cleared.

The focus is used once: a later return through the sidebar shows the page as it
was left. A coordinator lands at the top of the project page, where the Coordinator
card is. A project that has since gone from the state poll shows the dashboard, as
today.

## 6. Tests

- **Server:** the route answers a thread (open, then archived), the coordinator, a
  previous coordinator, a removed thread (404) and an unknown id (404).
- **Client:**
  - the factory registers the header seat with id `sensencajo` and order -20;
  - a thread session renders `‹ <name>` with its aria-label;
  - clicking it sets the view and calls `selectPanel('sensencajo')`;
  - the page then shows the project with that row opened, a resolved thread on
    History;
  - a coordinator session lands on the project page with no row opened;
  - an unknown session renders nothing.
- **Not tested:** where DSH draws the header and how it clips. That is the live
  check.

## 7. Out of scope

- An entry in the header's "…" menu or on sidebar session rows. The header button is
  the one way back; more places would add clutter until one proves missing.
- The `conversation.header.leading` seat. DSH describes it as global navigation and
  nothing occupies it today. But it holds one plugin only, and it is root scope, so
  it would need the current session worked out from DSH's session list.
- A keyboard shortcut.

## 8. Risks

- **A blank session shows no header actions.** A new coordinator is blank until its
  first turn, which it starts on its own (0010). Accepted.
- **DSH renames or drops the seat.** The button disappears and nothing else breaks.
  The client test pins the seat's name.
- **The header clips overflow.** A long project name is cut at 160px with the full
  name in `title`.

## 9. Decisions

The decision rows are in [decisions.yaml](decisions.yaml).

## 10. Phasing

- **P1 — The way back.** The route, the header button and the landing, with their
  tests. Rows 1–6. It waits on nothing.
